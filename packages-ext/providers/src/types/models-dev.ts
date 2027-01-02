export type KnownModelType = 'chat' | 'decision' | 'embedding' | 'image' | 'speech' | 'transcription'

export type KnownProtocol
  = | 'chat'
    | 'decisions'
    | 'embeddings'
    | 'generateContent'
    | 'generations'
    | 'messages'
    | 'responses'
    | 'speech'
    | 'systemone'
    | 'transcriptions'

export interface ModelCapabilities {
  [key: string]: unknown
  batch?: boolean
  cache?: false | Record<string, unknown>
  reasoning?: {
    [key: string]: unknown
    budget?: { max?: number, min?: number }
    default?: unknown
    effort?: string[]
    supported?: boolean
    toggle?: boolean
  }
  service_tier?: string[]
  structured_output?: boolean
  temperature?: boolean
  tools?: {
    [key: string]: unknown
    supported?: boolean
  }
  top_k?: boolean
  top_p?: boolean
}

export interface ModelCost {
  [key: string]: unknown
  text?: {
    [key: string]: unknown
    input?: {
      [key: string]: unknown
      cache?: { [key: string]: unknown, read?: number, write?: number | Record<string, number> }
      price?: number
    }
    output?: { [key: string]: unknown, price?: number }
  }
  web_search?: { [key: string]: unknown, price?: number }
}

export interface ModelLimit {
  context?: number
  input?: number
  output?: number
}

export interface ModelModalities {
  input: string[]
  output: string[]
}

export type ModelType = KnownModelType | (string & {})

export type Protocol = KnownProtocol | (string & {})

export interface RouteAuth {
  header: string
  prefix?: string
}

export interface RouteCapabilities {
  [key: string]: unknown
  tools?: {
    [key: string]: unknown
    choice?: string[]
    freeform?: string[]
    search?: boolean
    strict?: boolean
    updates?: string[]
  }
}

export interface RouteCompatibility {
  [key: string]: unknown
  max_tokens_field?: string
  media_input?: string
  reasoning_field?: string
}
