import type {
  ModelCapabilities,
  ModelCost,
  ModelLimit,
  ModelModalities,
  ModelType,
  Protocol,
  RouteAuth,
  RouteCapabilities,
  RouteCompatibility,
} from './models-dev'

export type BaseURLInput = Partial<Record<Protocol, string | URL>> | string | URL

export type Modality = 'decision' | 'embed' | 'image' | 'speech' | 'text' | 'transcription'

export declare const providerModels: unique symbol

export declare const providersBulk: unique symbol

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

export interface Provider<TModels extends ProviderModels = ProviderModels> {
  defaults?: Partial<Record<Protocol, RouteDefaults>>
  doc?: string
  env: string[]
  id: string
  models: Record<string, Model>
  name: string
  readonly [providerModels]?: TModels
}

export interface ProviderEndpoint {
  baseURL: BaseURLInput
  id?: string
  name?: string
}

export type ProviderInput<TModels extends ProviderModels = ProviderModels> = Provider<TModels> | ProviderEndpoint

export type ProviderModelId<TModels extends ProviderModels = ProviderModels>
  = [NonNullable<TModels[keyof TModels]> & string] extends [never]
    ? string
    : NonNullable<TModels[keyof TModels]> & string

export type ProviderModels = Partial<Record<Modality, string>>

export type ProvidersData<TId extends string = string> = Record<TId, ProviderInput>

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

export type RouteDefaults = Omit<Route, 'protocol'>

export interface RoutePatch {
  auth?: RouteAuth
  excludeProtocols?: readonly Protocol[]
  headers?: Record<string, string>
  query?: Record<string, string>
}
