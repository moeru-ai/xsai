export type Adapter<TModel = unknown> = (options: HttpOptions) => TModel

export type ApiKeyInput = (() => string | undefined) | string

export interface CacheCost {
  [key: string]: unknown
  explicit?: {
    [key: string]: unknown
    read?: number
    storage?: number
    write?: number | Record<string, number>
  }
  read?: number
  storage?: number
  write?: number | Record<string, number>
}

export interface CacheDetail {
  [key: string]: unknown
  max_breakpoints?: number
  min_tokens?: number
  targets?: string[]
  ttl?: string[]
}

export interface CostMultiplier {
  [key: string]: unknown
  factor?: Record<string, number>
  when?: Record<string, unknown>
}

export interface CostRate {
  [key: string]: unknown
  cache?: CacheCost
  overrides?: CostRateOverride[]
  price?: number
}

export interface CostRateOverride {
  [key: string]: unknown
  cache?: CacheCost
  price?: number
  when?: Record<string, unknown>
}

export type Fetch = (request: Request) => Promise<Response>

export type HeadersInput = (() => Record<string, string | undefined>) | Record<string, string | undefined>

/** Structural match for `@xsai/shared`'s `HttpOptions` with zero runtime coupling. */
export interface HttpOptions {
  apiKey?: string
  baseURL: string | URL
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: Record<string, string | undefined>
  model: string
  path?: string
}

export type KnownModelType = 'chat' | 'decision' | 'embedding' | 'image' | 'speech' | 'transcription'

export type KnownProtocol
  = | 'chat'
    | 'decisions'
    | 'embeddings'
    | 'generations'
    | 'interactions'
    | 'messages'
    | 'responses'
    | 'speech'
    | 'systemone'
    | 'transcriptions'

export interface Model {
  capabilities?: ModelCapabilities
  cost?: ModelCost
  description?: string
  id: string
  limit?: ModelLimit
  modalities?: ModelModalities
  name: string
  /** Keyed by protocol in upstream declaration order (native protocol first). */
  routes: Partial<Record<Protocol, Route>>
  status?: string
  type: ModelType
}

/** Matches models.dev v2 `capabilities` schema while allowing unknown upstream fields. */
export interface ModelCapabilities {
  [key: string]: unknown
  batch?: boolean
  cache?: false | {
    [key: string]: unknown
    explicit?: boolean | CacheDetail
    implicit?: boolean | CacheDetail
  }
  effort_updates?: boolean
  prompt_cache_key?: boolean
  reasoning?: {
    [key: string]: unknown
    budget?: {
      [key: string]: unknown
      max?: number
      min?: number
    }
    default?: unknown
    effort?: string[]
    supported?: boolean
    toggle?: boolean
  }
  service_tier?: string[]
  store?: boolean
  stream_usage?: boolean
  structured_output?: boolean
  system_updates?: boolean
  temperature?: boolean
  tools?: {
    [key: string]: unknown
    supported?: boolean
  }
  top_k?: boolean
  top_p?: boolean
}

/** Matches models.dev v2 `cost` schema while allowing unknown upstream fields. */
export interface ModelCost {
  [key: string]: unknown
  audio?: Record<string, unknown>
  image?: Record<string, unknown>
  multipliers?: CostMultiplier[]
  text?: {
    [key: string]: unknown
    input?: CostRate
    output?: CostRate
  }
  video?: Record<string, unknown>
  web_search?: {
    [key: string]: unknown
    price?: number
  }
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

export type OptionsTransform = (options: HttpOptions, context: RouteContext) => HttpOptions

export type Protocol = KnownProtocol | (string & {})

export interface Provider<TModel extends string = string> {
  defaults?: Partial<Record<Protocol, RouteDefaults>>
  doc?: string
  env: string[]
  id: string
  models: Record<TModel, Model>
  name: string
}

export interface ResolvedRoute {
  options: HttpOptions
  protocol: Protocol
  route: Route
}

export interface ResolveRouteOptions {
  apiKey?: ApiKeyInput
  baseURL?: string | URL
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: HeadersInput
  protocols: Protocol | readonly Protocol[]
  transform?: OptionsTransform
  variables?: Record<string, string>
}

export interface Route {
  auth?: RouteAuth
  baseURL: string
  capabilities?: RouteCapabilities
  compatibility?: RouteCompatibility
  headers?: Record<string, string>
  path?: string
  protocol: Protocol
  query?: Record<string, string>
  variables?: string[]
}

export interface RouteAuth {
  header: string
  prefix?: string
}

/** Matches models.dev v2 route-level `capabilities` schema while allowing unknown upstream fields. */
export interface RouteCapabilities {
  [key: string]: unknown
  effort_updates?: boolean
  system_updates?: boolean
  tools?: {
    [key: string]: unknown
    choice?: string[]
    freeform?: string[]
    search?: boolean
    strict?: boolean
    updates?: string[]
  }
}

/** Matches models.dev v2 route-level `compatibility` schema while allowing unknown upstream fields. */
export interface RouteCompatibility {
  [key: string]: unknown
  max_tokens_field?: string
  media_input?: string
  reasoning_field?: string
}

export interface RouteContext {
  model: string
  protocol: Protocol
  provider: Provider
  route: Route
  variables?: Record<string, string>
}

export type RouteDefaults = Omit<Route, 'protocol'>

export interface RoutePatch {
  auth?: RouteAuth
  headers?: Record<string, string>
  query?: Record<string, string>
}
