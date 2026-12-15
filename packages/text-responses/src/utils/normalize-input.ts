import type {
  AssistantMessage,
  AudioPart,
  FilePart,
  ImagePart,
  Message,
  ReasoningPart,
  RefusalPart,
  TextPart,
  ToolCallPart,
  ToolResultPart,
  ToolResultPartContent,
  UserMessage,
} from '@xsai/text'

import type {
  DeveloperMessageItemParam,
  FunctionCallItemParam,
  FunctionCallOutputItemParam,
  InputFileContentParam,
  InputImageContentParamAutoParam,
  InputTextContentParam,
  ItemParam,
  OutputTextContentParam,
  ReasoningItemParam,
  RefusalContentParam,
  SystemMessageItemParam,
  UserMessageItemParam,
} from '../generated'
import type { ResponsesPartMetadata } from '../types/provider-metadata'

import { XSAIError } from '@xsai/shared'

// The generated OpenResponses schema does not yet include OpenAI's `input_audio` part.
interface InputAudioContentParam {
  audio_url: string
  type: 'input_audio'
}

type InputMessageContent = InputAudioContentParam | InputImageContentParamAutoParam | InputTextContentParam | ResponsesInputFileContentParam

type ReplayItem = ItemParam | Record<string, unknown> | ResponsesUserMessageItemParam

// The generated OpenResponses schema does not yet include OpenAI's `input_file.detail`.
interface ResponsesInputFileContentParam extends InputFileContentParam {
  detail?: 'auto' | 'high' | 'low'
}

interface ResponsesUserMessageItemParam extends Omit<UserMessageItemParam, 'content'> {
  content: InputMessageContent[] | string
}

const normalizeAudioPart = (part: AudioPart): InputAudioContentParam => {
  const data = part.data.toString()

  if (data.startsWith('data:'))
    return { audio_url: data, type: 'input_audio' }

  throw new XSAIError('invalid-input', 'Audio part data must be a base64 data: URL')
}

const normalizeInputTextPart = (part: TextPart): InputTextContentParam => ({
  text: part.text,
  type: 'input_text',
})

const normalizeOutputTextPart = (part: TextPart): OutputTextContentParam => ({
  // The generated OpenResponses type lists only URL citations.
  annotations: part.providerMetadata?.responses?.citations as OutputTextContentParam['annotations'],
  text: part.text,
  type: 'output_text',
})

const normalizeImagePart = (part: ImagePart): InputImageContentParamAutoParam => ({
  detail: part.detail,
  image_url: part.data.toString(),
  type: 'input_image',
})

const normalizeFilePart = (part: FilePart): ResponsesInputFileContentParam => {
  const data = part.data.toString()
  const protocol = URL.parse(data)?.protocol

  return protocol === 'http:' || protocol === 'https:'
    ? { detail: part.detail, file_url: data, filename: part.filename, type: 'input_file' }
    : { detail: part.detail, file_data: data, filename: part.filename, type: 'input_file' }
}

const normalizeReasoningPart = (part: ReasoningPart): ReasoningItemParam | undefined => {
  const metadata = part.providerMetadata?.responses
  if (metadata?.encryptedContent == null && metadata?.itemId == null)
    return undefined

  return {
    encrypted_content: metadata.encryptedContent,
    id: metadata.itemId,
    summary: part.content
      .filter(content => content.type === 'summary')
      .map(content => ({ text: content.text, type: 'summary_text' })),
    type: 'reasoning',
  }
}

const normalizeToolCallPart = (part: ToolCallPart, replay: boolean): FunctionCallItemParam => {
  const metadata = replay ? part.providerMetadata?.responses : undefined
  return {
    arguments: part.arguments,
    call_id: part.callId,
    id: metadata?.itemId,
    name: part.name,
    status: metadata?.status as FunctionCallItemParam['status'],
    type: 'function_call',
  }
}

const normalizeToolResultContent = (content: ToolResultPartContent): InputImageContentParamAutoParam | InputTextContentParam => {
  switch (content.type) {
    case 'image':
      return normalizeImagePart(content)
    case 'text':
      return normalizeInputTextPart(content)
  }
}

const normalizeToolResultPart = (part: ToolResultPart): FunctionCallOutputItemParam => ({
  call_id: part.callId,
  output: Array.isArray(part.output) ? part.output.map(normalizeToolResultContent) : part.output,
  type: 'function_call_output',
})

type MessageItemContent = OutputTextContentParam | RefusalContentParam

const normalizeAssistantMessage = (message: AssistantMessage, source: string): readonly ReplayItem[] => {
  if (typeof message.content === 'string')
    return [{ content: [{ text: message.content, type: 'output_text' }], role: 'assistant', type: 'message' }]

  const replay = message.source === source
  const items: ReplayItem[] = []
  let content: MessageItemContent[] = []
  let metadata: ResponsesPartMetadata | undefined

  const flushContent = (): void => {
    if (content.length === 0)
      return

    items.push({
      content,
      id: metadata?.itemId,
      phase: metadata?.phase,
      role: 'assistant',
      status: metadata?.status,
      type: 'message',
    })
    content = []
    metadata = undefined
  }

  // Parts of one message item share its `itemId`. A new id starts a new item.
  const pushContent = (part: RefusalPart | TextPart, item: MessageItemContent): void => {
    const next = replay ? part.providerMetadata?.responses : undefined
    if (content.length > 0 && next?.itemId !== metadata?.itemId)
      flushContent()
    if (content.length === 0)
      metadata = next
    content.push(item)
  }

  for (const part of message.content) {
    switch (part.type) {
      case 'provider':
        if (replay) {
          flushContent()
          items.push(part.value as Record<string, unknown>)
        }
        break
      case 'reasoning': {
        const reasoning = replay ? normalizeReasoningPart(part) : undefined
        if (reasoning != null) {
          flushContent()
          items.push(reasoning)
        }
        break
      }
      case 'refusal':
        pushContent(part, { refusal: part.refusal, type: 'refusal' })
        break
      case 'text':
        pushContent(part, normalizeOutputTextPart(part))
        break
      case 'tool-call':
        flushContent()
        items.push(normalizeToolCallPart(part, replay))
        break
    }
  }

  flushContent()
  return items
}

const normalizeUserMessage = (message: UserMessage): ReplayItem[] => {
  const createMessageItem = (content: InputMessageContent[] | string): ResponsesUserMessageItemParam => ({
    content,
    role: 'user',
    type: 'message',
  })

  if (typeof message.content === 'string')
    return [createMessageItem(message.content)]

  const items: ReplayItem[] = []
  let content: InputMessageContent[] = []

  const flushContent = (): void => {
    if (content.length === 0)
      return

    items.push(createMessageItem(content))
    content = []
  }

  for (const part of message.content) {
    switch (part.type) {
      case 'audio':
        content.push(normalizeAudioPart(part))
        break
      case 'file':
        content.push(normalizeFilePart(part))
        break
      case 'image':
        content.push(normalizeImagePart(part))
        break
      case 'text':
        content.push(normalizeInputTextPart(part))
        break
      case 'tool-result':
        flushContent()
        items.push(normalizeToolResultPart(part))
        break
    }
  }

  flushContent()
  return items
}

const normalizeMessage = (message: Message, source: string): readonly ReplayItem[] => {
  switch (message.role) {
    case 'assistant':
      return normalizeAssistantMessage(message, source)
    case 'developer':
      return [{
        content: typeof message.content === 'string' ? message.content : message.content.map(normalizeInputTextPart),
        role: 'developer',
        type: 'message',
      } satisfies DeveloperMessageItemParam]
    case 'system':
      return [{
        content: typeof message.content === 'string' ? message.content : message.content.map(normalizeInputTextPart),
        role: 'system',
        type: 'message',
      } satisfies SystemMessageItemParam]
    case 'user':
      return normalizeUserMessage(message)
  }
}

/** @internal */
export const normalizeInput = (input: readonly Message[] | string, source: string): ReplayItem[] => typeof input === 'string'
  ? [{ content: input, role: 'user', type: 'message' }]
  : input.flatMap(message => normalizeMessage(message, source))
