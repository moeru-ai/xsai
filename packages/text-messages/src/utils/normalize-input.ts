import type {
  AssistantMessage,
  AssistantMessageContent,
  FilePart,
  ImagePart,
  LanguageModelOptions,
  ReasoningPart,
  SystemMessageContent,
  TextPart,
  ToolCallPart,
  ToolResultPart,
  ToolResultPartContent,
  UserMessage,
  UserMessageContent,
} from '@xsai/text'

import type { ContentBlock, DocumentBlock, ImageBlock, InputMessage, TextBlock, ToolResultBlock, ToolUseBlock } from '../types'

import { XSAIError } from '@xsai/shared'

interface DataUrl {
  charset?: string
  data: string
  mediaType: string
}

const parseDataUrl = (str: string): DataUrl | undefined => {
  const match = /^data:([^;,]+)((?:;[^;,]*)*);base64,(.*)$/s.exec(str)
  if (match == null)
    return

  const [, mediaType, params, data] = match

  return {
    charset: /;\s*charset=([^;]*)/i.exec(params)?.[1],
    data,
    mediaType,
  }
}

const normalizeInputTextPart = (part: TextPart, includeCitations = true): TextBlock => ({
  cache_control: part.providerMetadata?.messages?.cacheControl,
  citations: includeCitations ? part.providerMetadata?.messages?.citations : undefined,
  text: part.text,
  type: 'text',
})

const normalizeImagePart = (part: ImagePart): ImageBlock => {
  const data = part.data.toString()
  const dataUrl = parseDataUrl(data)

  if (dataUrl != null)
    return { source: { data: dataUrl.data, media_type: dataUrl.mediaType, type: 'base64' }, type: 'image' }

  if (URL.canParse(data))
    return { source: { type: 'url', url: data }, type: 'image' }

  throw new XSAIError('invalid-input', 'Image part data must be a URL or a base64 data: URL')
}

const normalizeFilePart = (part: FilePart): DocumentBlock => {
  const data = part.data.toString()
  const dataUrl = parseDataUrl(data)
  const title = part.filename

  if (dataUrl != null) {
    if (dataUrl.mediaType === 'text/plain') {
      return {
        source: {
          data: new TextDecoder(dataUrl.charset ?? 'utf-8').decode(Uint8Array.fromBase64(dataUrl.data)),
          media_type: 'text/plain',
          type: 'text',
        },
        title,
        type: 'document',
      }
    }

    if (dataUrl.mediaType !== 'application/pdf')
      throw new XSAIError('invalid-input', `Anthropic documents only support PDF or plain text, got: ${dataUrl.mediaType}`)

    return { source: { data: dataUrl.data, media_type: 'application/pdf', type: 'base64' }, title, type: 'document' }
  }

  if (/^https?:$/.test(URL.parse(data)?.protocol ?? ''))
    return { source: { type: 'url', url: data }, title, type: 'document' }

  return { source: { data, media_type: 'text/plain', type: 'text' }, title, type: 'document' }
}

const normalizeToolResultContent = (content: ToolResultPartContent): ImageBlock | TextBlock => {
  switch (content.type) {
    case 'image':
      return normalizeImagePart(content)
    case 'text':
      return normalizeInputTextPart(content)
  }
}

const normalizeToolResultPart = (part: ToolResultPart): ToolResultBlock => ({
  content: typeof part.output === 'string' ? part.output : part.output.map(normalizeToolResultContent),
  is_error: part.isError,
  tool_use_id: part.callId,
  type: 'tool_result',
})

// Only called for the same source, so thinking goes back as that endpoint sent it, signed or not.
const normalizeReasoningPart = (part: ReasoningPart): ContentBlock[] => {
  const metadata = part.providerMetadata?.messages
  if (metadata?.redactedData != null)
    return [{ data: metadata.redactedData, type: 'redacted_thinking' }]

  const thinking = part.content
    .filter(content => content.type === 'text')
    .map(content => content.text)
    .join('')
  if (thinking === '' && metadata?.signature == null)
    return []
  return [{ ...(metadata?.signature == null ? {} : { signature: metadata.signature }), thinking, type: 'thinking' }]
}

const parseToolInput = (args: string): Record<string, unknown> => {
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

const normalizeToolCallPart = (part: ToolCallPart): ToolUseBlock => ({
  id: part.callId,
  input: parseToolInput(part.arguments),
  name: part.name,
  type: 'tool_use',
})

const normalizeUserPart = (part: UserMessageContent): ContentBlock => {
  switch (part.type) {
    case 'audio':
      throw new XSAIError('invalid-input', 'Audio parts are not supported on the Messages API')
    case 'file':
      return normalizeFilePart(part)
    case 'image':
      return normalizeImagePart(part)
    case 'text':
      return normalizeInputTextPart(part)
    case 'tool-result':
      return normalizeToolResultPart(part)
  }
}

const normalizeAssistantPart = (part: AssistantMessageContent, replay: boolean): ContentBlock[] => {
  switch (part.type) {
    case 'provider':
      return replay ? [part.value as ContentBlock] : []
    case 'reasoning':
      return replay ? normalizeReasoningPart(part) : []
    // Messages has no refusal block. The refusal is still what the assistant said.
    case 'refusal':
      return part.refusal === '' ? [] : [{ text: part.refusal, type: 'text' }]
    case 'text':
      return [normalizeInputTextPart(part, replay)]
    case 'tool-call':
      return [normalizeToolCallPart(part)]
  }
}

const normalizeUserMessage = (message: UserMessage): InputMessage => ({
  content: typeof message.content === 'string'
    ? [{ text: message.content, type: 'text' }]
    : message.content.map(normalizeUserPart),
  role: 'user',
})

const normalizeAssistantMessage = (message: AssistantMessage, source: string): InputMessage | undefined => {
  const replay = message.source === source
  const content: ContentBlock[] = typeof message.content === 'string'
    ? [{ text: message.content, type: 'text' }]
    : message.content.flatMap(part => normalizeAssistantPart(part, replay))
  return content.length === 0 ? undefined : { content, role: 'assistant' }
}

export interface NormalizedInput {
  messages: InputMessage[]
  system?: TextBlock[]
}

const systemText = (content: readonly SystemMessageContent[] | string): TextBlock[] => typeof content === 'string'
  ? [{ text: content, type: 'text' }]
  : content.map(part => normalizeInputTextPart(part))

/** @internal */
export const normalizeInput = (input: LanguageModelOptions['input'], source: string): NormalizedInput => {
  const system: TextBlock[] = []
  const messages: InputMessage[] = []

  for (const message of typeof input === 'string'
    ? [{ content: input, role: 'user' as const }]
    : input) {
    switch (message.role) {
      case 'assistant':
        {
          const assistant = normalizeAssistantMessage(message, source)
          if (assistant != null)
            messages.push(assistant)
        }
        break
      case 'system':
        // Only leading messages can move: moving a later one would change the cached prefix.
        if (messages.length === 0)
          system.push(...systemText(message.content))
        else
          messages.push({ clear_at: message.providerMetadata?.messages?.clearAt, content: systemText(message.content), role: 'system' })
        break
      case 'user':
        messages.push(normalizeUserMessage(message))
        break
    }
  }

  return {
    messages,
    system: system.length === 0 ? undefined : system,
  }
}
