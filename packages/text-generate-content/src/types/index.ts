import type { GenerateContentGroundingMetadata } from './provider-metadata'

export interface Blob {
  data: string
  displayName?: string
  mimeType: string
}

export interface Candidate {
  content?: Content
  finishMessage?: string
  finishReason?: string
  groundingMetadata?: GenerateContentGroundingMetadata
  index?: number
}

export interface Content {
  parts?: Part[]
  role?: 'model' | 'user'
}

export interface FileData {
  displayName?: string
  fileUri: string
  mimeType?: string
}

export interface FunctionCall {
  args?: Record<string, unknown>
  id?: string
  name: string
}

export interface FunctionDeclaration {
  description?: string
  name: string
  parametersJsonSchema?: Record<string, unknown>
}

export interface FunctionResponse {
  id?: string
  name: string
  parts?: FunctionResponsePart[]
  response: Record<string, unknown>
}

export interface FunctionResponsePart {
  fileData?: FileData
  inlineData?: Blob
}

export interface GenerateContentErrorChunk {
  error: {
    code?: number
    message: string
    status?: string
  }
}

export interface GenerateContentResponse {
  candidates?: Candidate[]
  modelVersion?: string
  promptFeedback?: {
    blockReason?: string
  }
  responseId?: string
  usageMetadata?: UsageMetadata
}

export type GenerateContentToolChoice
  = | { allowedFunctionNames?: string[], mode: 'ANY' }
    | { mode: 'AUTO' | 'NONE' }

/**
 * One wire Part. A Part holds one data field. Fields this adapter does not read, such as a server-side `toolCall`,
 * stay on the object so a replay sends them back unchanged.
 */
export interface Part {
  [key: string]: unknown
  fileData?: FileData
  functionCall?: FunctionCall
  functionResponse?: FunctionResponse
  inlineData?: Blob
  text?: string
  thought?: boolean
  thoughtSignature?: string
}

export interface UsageMetadata {
  cachedContentTokenCount?: number
  candidatesTokenCount?: number
  promptTokenCount?: number
  thoughtsTokenCount?: number
  toolUsePromptTokenCount?: number
  totalTokenCount?: number
}
