import type {
  AssistantMessage,
  AssistantMessageContent,
  LanguageModelOptions,
  SystemMessageContent,
  ToolResultPart,
  ToolResultPartContent,
  UserMessage,
  UserMessageContent,
} from '@xsai/text'

import type { Content, FunctionResponsePart, Part } from '../types'

import { XSAIError } from '@xsai/shared'

/**
 * A documented value that skips signature validation for a function call that this endpoint did not generate, for
 * example a call from another model's history.
 * https://ai.google.dev/gemini-api/docs/thought-signatures#faqs
 */
const FOREIGN_CALL_SIGNATURE = 'skip_thought_signature_validator'

interface DataUrl {
  data: string
  mediaType: string
}

const parseDataUrl = (str: string): DataUrl | undefined => {
  const match = /^data:([^;,]+)(?:;[^;,]*)*;base64,(.*)$/s.exec(str)
  if (match == null)
    return
  const [, mediaType, data] = match
  return { data, mediaType }
}

/** Inline bytes for a base64 data URL, or a file reference for any other URL. */
const normalizeMedia = (value: string | URL, displayName?: string): Part => {
  const data = value.toString()
  const dataUrl = parseDataUrl(data)
  if (dataUrl != null)
    return { inlineData: { data: dataUrl.data, mimeType: dataUrl.mediaType, ...(displayName == null ? {} : { displayName }) } }
  if (URL.canParse(data))
    return { fileData: { fileUri: data, ...(displayName == null ? {} : { displayName }) } }
  throw new XSAIError('invalid-input', 'Media part data must be a URL or a base64 data: URL')
}

const parseArgs = (args: string): Record<string, unknown> => {
  try {
    const parsed: unknown = JSON.parse(args)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {}
  }
  catch {
    return {}
  }
}

/**
 * A function response takes a JSON object. `output` holds the result and `error` a failure. Images go in `parts`, and
 * the object names them by `$ref`.
 * https://ai.google.dev/api/generate-content#FunctionResponse
 */
const normalizeToolResult = (part: ToolResultPart, name: string): Part => {
  const key = part.isError === true ? 'error' : 'output'
  if (typeof part.output === 'string')
    return { functionResponse: { id: part.callId, name, response: { [key]: part.output } } }

  const text = part.output.filter(content => content.type === 'text').map(content => content.text).join('\n')
  const images = part.output.filter((content): content is Extract<ToolResultPartContent, { type: 'image' }> => content.type === 'image')
  const refs = images.map((_, index) => `image-${index}`)
  const parts = images.map((image, index) => normalizeMedia(image.data, refs[index]) as FunctionResponsePart)
  return {
    functionResponse: {
      id: part.callId,
      name,
      ...(parts.length === 0 ? {} : { parts }),
      response: {
        [key]: text,
        ...(refs.length === 0 ? {} : { images: refs.map(ref => ({ $ref: ref })) }),
      },
    },
  }
}

const normalizeUserPart = (part: UserMessageContent, callNames: ReadonlyMap<string, string>): Part => {
  switch (part.type) {
    case 'audio':
    case 'image':
      return normalizeMedia(part.data)
    case 'file':
      return normalizeMedia(part.data, part.filename)
    case 'text':
      return { text: part.text }
    case 'tool-result': {
      const name = callNames.get(part.callId)
      if (name == null)
        throw new XSAIError('invalid-input', `No tool call in the input matches the tool result ${part.callId}`)
      return normalizeToolResult(part, name)
    }
  }
}

const withSignature = (part: Part, signature: string | undefined): Part =>
  signature == null ? part : { ...part, thoughtSignature: signature }

const portablePart = (part: AssistantMessageContent, signature: string | undefined): Part[] => {
  switch (part.type) {
    case 'provider':
    case 'reasoning':
      return []
    case 'refusal':
      return part.refusal === '' ? [] : [{ text: part.refusal }]
    case 'text':
      return part.text === '' && signature == null ? [] : [withSignature({ text: part.text }, signature)]
    case 'tool-call':
      return [withSignature({ functionCall: { args: parseArgs(part.arguments), id: part.callId, name: part.name } }, signature)]
  }
}

/** Native parts and thoughts go back only to the endpoint that sent them. */
const replayPart = (part: AssistantMessageContent): Part[] => {
  switch (part.type) {
    case 'provider':
      return [part.value as Part]
    case 'reasoning': {
      const signature = part.providerMetadata?.generateContent?.thoughtSignature
      const text = part.content.map(content => content.text).join('')
      return text === '' && signature == null ? [] : [withSignature({ text, thought: true }, signature)]
    }
    case 'refusal':
    case 'text':
    case 'tool-call':
      return portablePart(part, part.providerMetadata?.generateContent?.thoughtSignature)
  }
}

const normalizeAssistantMessage = (message: AssistantMessage, source: string): Content | undefined => {
  const replay = message.source === source
  const parts = typeof message.content === 'string'
    ? [{ text: message.content }]
    : message.content.flatMap(part => replay ? replayPart(part) : portablePart(part, undefined))
  // Gemini 3 and later reject a function call of the current turn without a signature.
  const firstCall = parts.find(part => part.functionCall != null)
  if (!replay && firstCall != null)
    firstCall.thoughtSignature = FOREIGN_CALL_SIGNATURE
  return parts.length === 0 ? undefined : { parts, role: 'model' }
}

const normalizeUserMessage = (message: UserMessage, callNames: ReadonlyMap<string, string>): Content => ({
  parts: typeof message.content === 'string'
    ? [{ text: message.content }]
    : message.content.map(part => normalizeUserPart(part, callNames)),
  role: 'user',
})

const systemText = (content: readonly SystemMessageContent[] | string): Part[] => typeof content === 'string'
  ? [{ text: content }]
  : content.map(part => ({ text: part.text }))

export interface NormalizedInput {
  contents: Content[]
  systemInstruction?: Content
}

/** A function response names its function, and a tool result carries only the call id. */
const recordCallNames = (message: AssistantMessage, callNames: Map<string, string>): void => {
  if (typeof message.content === 'string')
    return
  for (const part of message.content) {
    if (part.type === 'tool-call')
      callNames.set(part.callId, part.name)
  }
}

/** @internal */
export const normalizeInput = (input: LanguageModelOptions['input'], source: string): NormalizedInput => {
  const system: Part[] = []
  const contents: Content[] = []
  const callNames = new Map<string, string>()

  for (const message of typeof input === 'string'
    ? [{ content: input, role: 'user' as const }]
    : input) {
    switch (message.role) {
      case 'assistant': {
        recordCallNames(message, callNames)
        const content = normalizeAssistantMessage(message, source)
        if (content != null)
          contents.push(content)
        break
      }
      case 'system':
        // The wire has no system role in `contents`. A later system message stays in place as user text.
        if (contents.length === 0)
          system.push(...systemText(message.content))
        else
          contents.push({ parts: systemText(message.content), role: 'user' })
        break
      case 'user':
        contents.push(normalizeUserMessage(message, callNames))
        break
    }
  }

  return {
    contents,
    systemInstruction: system.length === 0 ? undefined : { parts: system },
  }
}
