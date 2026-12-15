import type {
  AssistantMessage,
  AudioPart,
  FilePart,
  ImagePart,
  LanguageModelOptions,
  ReasoningPart,
  TextPart,
  ToolCallPart,
  ToolResultPart,
  UserMessage,
  UserMessageContent,
} from '@xsai/text'

import type { ChatContentPart, ChatMessage } from '../types'

import { XSAIError } from '@xsai/shared'

const joinText = (content: readonly { text: string }[] | string): string => typeof content === 'string'
  ? content
  : content.map(part => part.text).join('')

const collapseText = (content: ChatContentPart[] | string): ChatContentPart[] | string =>
  Array.isArray(content) && content.every(part => part.type === 'text') ? joinText(content) : content

const normalizeInputTextPart = (part: TextPart): ChatContentPart => ({
  text: part.text,
  type: 'text',
})

const normalizeImagePart = (part: ImagePart): ChatContentPart => {
  const data = part.data.toString()

  if (URL.canParse(data))
    return { image_url: { detail: part.detail, url: data }, type: 'image_url' }

  throw new XSAIError('invalid-input', 'Image part data must be a URL or a base64 data: URL')
}

const normalizeFilePart = (part: FilePart): ChatContentPart => {
  const data = part.data.toString()

  if (data.startsWith('data:'))
    return { file: { file_data: data, filename: part.filename }, type: 'file' }

  throw new XSAIError('invalid-input', 'File part data must be a base64 data: URL')
}

// Chat Completions tool messages only take text, so images move to a user message after the tool messages.
const normalizeToolResultPart = (part: ToolResultPart, images: ChatContentPart[]): ChatMessage => {
  const imageCount = images.length
  const text: string[] = []
  if (typeof part.output === 'string') {
    text.push(part.output)
  }
  else {
    for (const content of part.output) {
      if (content.type === 'image')
        images.push(normalizeImagePart(content))
      else
        text.push(content.text)
    }
  }

  const content = text.join('')
  return {
    // Some gateways reject empty tool content.
    content: content !== '' ? content : images.length > imageCount ? '(see attached image)' : '(no output)',
    role: 'tool',
    tool_call_id: part.callId,
  }
}

const reasoningText = (part: ReasoningPart): string =>
  part.content.map(content => content.text).filter(text => text !== '').join('\n\n')

const normalizeToolCallPart = (part: ToolCallPart): NonNullable<ChatMessage['tool_calls']>[number] => ({
  function: {
    arguments: part.arguments,
    name: part.name,
  },
  id: part.callId,
  type: 'function',
})

const normalizeAssistantMessage = (message: AssistantMessage, source: string): ChatMessage | undefined => {
  if (typeof message.content === 'string')
    return { content: message.content, role: 'assistant' }

  const content: ChatContentPart[] = []
  const reasoningParts: ReasoningPart[] = []
  const refusal: string[] = []
  const toolCalls: NonNullable<ChatMessage['tool_calls']> = []

  for (const part of message.content) {
    switch (part.type) {
      case 'provider':
        break
      case 'reasoning':
        reasoningParts.push(part)
        break
      case 'refusal':
        refusal.push(part.refusal)
        break
      case 'text':
        content.push(normalizeInputTextPart(part))
        break
      case 'tool-call':
        toolCalls.push(normalizeToolCallPart(part))
        break
    }
  }

  const reasoning = reasoningParts.map(reasoningText).filter(text => text !== '')
  // Text and summary are portable. Details and the field name belong to the source.
  const replayed = message.source === source ? reasoningParts : []
  const reasoningDetails = replayed.flatMap(part => part.providerMetadata?.chat?.reasoning_details ?? [])
  const reasoningField = replayed.reduce<'reasoning' | 'reasoning_content'>(
    (field, part) => part.providerMetadata?.chat?.reasoning_field ?? field,
    'reasoning_content',
  )

  if (content.length === 0 && reasoning.length === 0 && refusal.length === 0 && toolCalls.length === 0)
    return undefined

  return {
    // Some gateways reject `content: null` even when tool_calls is set.
    content: collapseText(content),
    reasoning_details: reasoningDetails.length === 0 ? undefined : reasoningDetails,
    [reasoningField]: reasoning.length === 0 ? undefined : reasoning.join(''),
    refusal: refusal.length === 0 ? undefined : refusal.join(''),
    role: 'assistant',
    tool_calls: toolCalls.length === 0 ? undefined : toolCalls,
  }
}

const AUDIO_CHAT_FORMATS: Record<string, string> = {
  'mp4': 'm4a',
  'mpeg': 'mp3',
  'vnd.wave': 'wav',
  'wave': 'wav',
  'x-flac': 'flac',
  'x-m4a': 'm4a',
  'x-wav': 'wav',
}

const normalizeAudioPart = (part: AudioPart): ChatContentPart => {
  const raw = part.data.toString()
  const match = /^data:audio\/([^;,]+)(?:;[^,]*)?;base64,(.+)$/i.exec(raw)
  if (match == null)
    throw new XSAIError('invalid-input', 'Audio part data must be a base64 audio data: URL')

  const subtype = match[1].toLowerCase()
  return {
    input_audio: {
      data: match[2],
      format: AUDIO_CHAT_FORMATS[subtype] ?? subtype,
    },
    type: 'input_audio',
  }
}

const normalizeUserPart = (part: Exclude<UserMessageContent, ToolResultPart>): ChatContentPart => {
  switch (part.type) {
    case 'audio':
      return normalizeAudioPart(part)
    case 'file':
      return normalizeFilePart(part)
    case 'image':
      return normalizeImagePart(part)
    case 'text':
      return normalizeInputTextPart(part)
  }
}

const normalizeUserMessage = (message: UserMessage, messages: ChatMessage[]): void => {
  if (typeof message.content === 'string') {
    messages.push({ content: message.content, role: 'user' })
    return
  }

  let content: ChatContentPart[] = []
  let images: ChatContentPart[] = []
  const flush = (): void => {
    if (images.length > 0) {
      content.unshift({ text: 'Attached image(s) from tool result:', type: 'text' }, ...images)
      images = []
    }

    if (content.length === 0)
      return

    messages.push({ content: collapseText(content), role: 'user' })
    content = []
  }

  for (const part of message.content) {
    if (part.type === 'tool-result') {
      if (content.length > 0)
        flush()
      messages.push(normalizeToolResultPart(part, images))
      continue
    }

    content.push(normalizeUserPart(part))
  }

  flush()
}

/** @internal */
export const normalizeInput = (options: LanguageModelOptions, source: string): ChatMessage[] => {
  const messages: ChatMessage[] = []

  if (options.instructions != null)
    messages.push({ content: options.instructions, role: 'system' })

  for (const message of typeof options.input === 'string'
    ? [{ content: options.input, role: 'user' as const }]
    : options.input) {
    switch (message.role) {
      case 'assistant':
        {
          const assistant = normalizeAssistantMessage(message, source)
          if (assistant != null)
            messages.push(assistant)
        }
        break
      case 'developer':
      case 'system':
        messages.push({ content: joinText(message.content), role: message.role })
        break
      case 'user':
        normalizeUserMessage(message, messages)
        break
    }
  }

  return messages
}
