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

export interface Provider<TModel extends string = string> {
  defaults?: Partial<Record<Protocol, RouteDefaults>>
  doc?: string
  env: string[]
  id: string
  models: Record<TModel, Model>
  name: string
}

export interface ProviderEndpoint {
  baseURL: BaseURLInput
  id?: string
  name?: string
}

export type ProviderInput<TModel extends string = string> = Provider<TModel> | ProviderEndpoint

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
  headers?: Record<string, string>
  query?: Record<string, string>
}
