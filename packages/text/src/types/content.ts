import type { PartProviderMetadata } from './metadata'

export interface AudioPart {
  data: string | URL
  type: 'audio'
}

export type Content = ContentMap[ContentType]

export interface ContentMap {
  'audio': AudioPart
  'file': FilePart
  'image': ImagePart
  'provider': ProviderPart
  'reasoning': ReasoningPart
  'refusal': RefusalPart
  'text': TextPart
  'tool-call': ToolCallPart
  'tool-result': ToolResultPart
}

export type ContentType = keyof ContentMap

export interface FilePart {
  data: string | URL
  detail?: 'auto' | 'high' | 'low'
  filename?: string
  type: 'file'
}

export interface ImagePart {
  data: string | URL
  detail?: 'auto' | 'high' | 'low'
  type: 'image'
}

export interface ProviderPart {
  type: 'provider'
  value: unknown
}

export interface ReasoningPart {
  content: ReasoningPartContent[]
  providerMetadata?: PartProviderMetadata
  type: 'reasoning'
}

export interface ReasoningPartContent {
  text: string
  type: 'summary' | 'text'
}

export interface RefusalPart {
  providerMetadata?: PartProviderMetadata
  refusal: string
  type: 'refusal'
}

export interface TextPart {
  providerMetadata?: PartProviderMetadata
  text: string
  type: 'text'
}

export interface ToolCallPart {
  arguments: string
  callId: string
  name: string
  providerMetadata?: PartProviderMetadata
  type: 'tool-call'
}

export interface ToolResultPart {
  callId: string
  isError?: boolean
  output: string | ToolResultPartContent[]
  type: 'tool-result'
}

export type ToolResultPartContent = ImagePart | TextPart
