export interface ChatChoice {
  // Azure prompt_filter_results frames omit delta.
  delta?: ChatDelta
  finish_reason: null | string
  index: number
}

export interface ChatChunk {
  choices?: ChatChoice[]
  error?: {
    message: string
    type?: string
  }
  id?: string
  model?: string
  usage?: ChatUsage | null
}

export type ChatContentPart
  = | { file: { file_data: string, filename?: string }, type: 'file' }
    | { image_url: { detail?: 'auto' | 'high' | 'low', url: string }, type: 'image_url' }
    | { input_audio: { data: string, format: string }, type: 'input_audio' }
    | { text: string, type: 'text' }

export interface ChatDelta {
  content?: null | string
  reasoning?: string
  reasoning_content?: string
  reasoning_details?: ChatReasoningDetail | ChatReasoningDetail[]
  refusal?: string
  role?: string
  tool_calls?: ChatToolCallDelta[]
}

export interface ChatMessage {
  content?: ChatContentPart[] | null | string
  reasoning_content?: string
  reasoning_details?: ChatReasoningDetail | ChatReasoningDetail[]
  refusal?: string
  role: 'assistant' | 'system' | 'tool' | 'user'
  tool_call_id?: string
  tool_calls?: ChatToolCall[]
}

export interface ChatReasoningDetail {
  [key: string]: unknown
  signature?: null | string
  summary?: string
  text?: null | string
  type: string
}

export interface ChatResponseFormat {
  json_schema: {
    description?: string
    name: string
    schema: Record<string, unknown>
    strict: boolean
  }
  type: 'json_schema'
}

export interface ChatTool {
  function: {
    description?: string
    name: string
    parameters: Record<string, unknown>
    strict?: boolean
  }
  type: 'function'
}

export interface ChatToolCall {
  function: {
    arguments: string
    name: string
  }
  id: string
  type: 'function'
}

export interface ChatToolCallDelta {
  function?: {
    arguments?: string
    name?: string
  }
  id?: string
  index?: number
  type?: 'function'
}

export type ChatToolChoice = 'auto' | 'none' | 'required' | { function: { name: string }, type: 'function' }

export interface ChatUsage {
  completion_tokens?: number
  completion_tokens_details?: {
    reasoning_tokens?: number
  }
  /** DeepSeek reports cache hits here instead of prompt_tokens_details. */
  prompt_cache_hit_tokens?: number
  prompt_tokens?: number
  prompt_tokens_details?: {
    cached_tokens?: number
  }
  total_tokens?: number
}
