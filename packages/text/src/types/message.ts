import type { AudioPart, FilePart, ImagePart, ProviderPart, ReasoningPart, RefusalPart, TextPart, ToolCallPart, ToolResultPart } from './content'
import type { MessageProviderMetadata } from './metadata'

export interface AssistantMessage {
  content: readonly AssistantMessageContent[] | string
  providerMetadata?: MessageProviderMetadata
  role: 'assistant'
  source?: string
}

export type AssistantMessageContent = ProviderPart | ReasoningPart | RefusalPart | TextPart | ToolCallPart

export type Message = MessageMap[MessageType]

export interface MessageMap {
  assistant: AssistantMessage
  system: SystemMessage
  user: UserMessage
}

export type MessageType = keyof MessageMap

export interface SystemMessage {
  content: readonly SystemMessageContent[] | string
  providerMetadata?: MessageProviderMetadata
  role: 'system'
}

export type SystemMessageContent = TextPart

export interface UserMessage {
  content: readonly UserMessageContent[] | string
  role: 'user'
}

export type UserMessageContent = AudioPart | FilePart | ImagePart | TextPart | ToolResultPart
