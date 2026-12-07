export type Adapter<TModel = unknown> = (options: HttpOptions) => TModel

export type ApiKeyInput = (() => string | undefined) | string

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
  capabilities?: Record<string, unknown>
  cost?: Record<string, unknown>
  description?: string
  id: string
  limit?: ModelLimit
  modalities?: ModelModalities
  name: string
  routes: Partial<Record<Protocol, Route>>
  status?: string
  type: ModelType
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
  capabilities?: Record<string, unknown>
  compatibility?: Record<string, unknown>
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

export interface RouteContext {
  model: string
  protocol: Protocol
  provider: Provider
  route: Route
  variables?: Record<string, string>
}

export type RouteDefaults = Omit<Route, 'protocol'>
