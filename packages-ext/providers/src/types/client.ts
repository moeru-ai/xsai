import type { Fetch, HttpOptions } from '@xsai/shared'

import type { Protocol } from './models-dev'
import type { BaseURLInput, Modality, Provider, ProviderModelId, ProviderModels, providersBulk, ProvidersData, Route } from './provider'

declare module '@xsai/shared' {
  interface XSAIErrorCauseMap {
    'unsupported-protocol': undefined
  }
}

export type { Fetch, HttpOptions }

export type Adapter<TModel = unknown> = (options: HttpOptions) => TModel

export type ApiKeyInput = (() => string | undefined) | string

export type HeadersInput = (() => Record<string, string | undefined>) | Record<string, string | undefined>

export type ModalityMethods<TModels extends ProviderModels, TProtocols extends ProtocolAdapters> = {
  [K in Modality]: (
    model: ModalityModel<TModels, K> | (string & {}),
    options?: ModelCallOptions<ProtocolKeys<TProtocols[K]>>,
  ) => ProtocolReturn<TProtocols[K]>
}

export type ModalityModel<TModels extends ProviderModels, K extends Modality>
  = K extends keyof TModels ? NonNullable<TModels[K]> & string : never

export interface ModelCallOptions<TProtocol extends string = Protocol> {
  apiKey?: ApiKeyInput
  baseURL?: BaseURLInput
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: HeadersInput
  protocol?: TProtocol
  variables?: Record<string, string>
}

export type ModelCatalogAdapter<TCatalog = unknown> = (
  options: Omit<HttpOptions, 'extraBody' | 'model' | 'path'>,
) => TCatalog

export type ModelCatalogReturn<TCatalog, TFallback = unknown>
  = TCatalog extends ModelCatalogAdapter<infer TResult> ? TResult : TFallback

export interface ProtocolAdapters {
  decision?: ProtocolGroup
  embed?: ProtocolGroup
  image?: ProtocolGroup
  models?: ModelCatalogAdapter
  speech?: ProtocolGroup
  text?: ProtocolGroup
  transcription?: ProtocolGroup
}

export type ProtocolGroup<TModel = unknown> = Record<string, Adapter<TModel> | undefined>

export type ProtocolKeys<TGroup> = TGroup extends ProtocolGroup ? keyof TGroup & string : Protocol

export type ProtocolReturn<TGroup, TFallback = unknown>
  = TGroup extends ProtocolGroup
    ? NonNullable<TGroup[keyof TGroup]> extends Adapter<infer TModel> ? TModel : TFallback
    : TFallback

export type ProviderClient<
  TModels extends ProviderModels = ProviderModels,
  TProtocols extends ProtocolAdapters = ProtocolAdapters,
> = ModalityMethods<TModels, TProtocols> & {
  readonly data: Provider<TModels>
  models: (options?: Omit<ModelCallOptions, 'extraBody' | 'protocol'>) => ModelCatalogReturn<TProtocols['models']>
  resolve: (model: ProviderModelId<TModels> | (string & {}), options: ResolveRouteOptions) => ResolvedRoute
}

export type ProviderEntryModels<TEntry>
  = TEntry extends Provider<infer TModels> ? TModels : ProviderModels

export interface ProviderOptions<TProtocols extends ProtocolAdapters = ProtocolAdapters> {
  apiKey?: ApiKeyInput
  baseURL?: BaseURLInput
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: HeadersInput
  protocols?: TProtocols
  variables?: Record<string, string>
}

export type ProvidersClient<
  TData extends ProvidersData = ProvidersData,
  TProtocols extends ProtocolAdapters = ProtocolAdapters,
> = ProvidersModalityMethods<TData, TProtocols> & {
  readonly data: TData
  models: (
    providerId: (keyof TData & string) | (string & {}),
    options?: Omit<ModelCallOptions, 'extraBody' | 'protocol'>,
  ) => ModelCatalogReturn<TProtocols['models']>
  provider: <TId extends (keyof TData & string) | (string & {})>(
    providerId: TId,
  ) => ProviderClient<
    TId extends keyof TData ? ProviderEntryModels<TData[TId]> : ProviderModels,
    TProtocols
  >
  resolve: (model: ProvidersModelId<TData> | (string & {}), options: ResolveRouteOptions) => ResolvedRoute
}

export type ProvidersModalityMethods<TData extends ProvidersData, TProtocols extends ProtocolAdapters> = {
  [K in Modality]: (
    model: ProvidersModalityModel<TData, K> | (string & {}),
    options?: ModelCallOptions<ProtocolKeys<TProtocols[K]>>,
  ) => ProtocolReturn<TProtocols[K]>
}

export type ProvidersModalityModel<TData extends ProvidersData, K extends Modality>
  = typeof providersBulk extends keyof TData
    ? `${keyof TData & string}/${string}`
    : {
        [TId in keyof TData & string]: `${TId}/${TData[TId] extends Provider<infer TModels> ? ModalityModel<TModels, K> : string}`
      }[keyof TData & string]

export type ProvidersModelId<TData extends ProvidersData>
  = typeof providersBulk extends keyof TData
    ? `${keyof TData & string}/${string}`
    : {
        [TId in keyof TData & string]: `${TId}/${TData[TId] extends Provider<infer TModels> ? ProviderModelId<TModels> : string}`
      }[keyof TData & string]

export interface ProvidersOptions<TProtocols extends ProtocolAdapters = ProtocolAdapters> {
  apiKey?: ((provider: Provider) => string | undefined) | string
  baseURL?: ((provider: Provider) => BaseURLInput | undefined) | BaseURLInput
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: ((provider: Provider) => Record<string, string | undefined> | undefined) | Record<string, string | undefined>
  protocols?: TProtocols
  variables?: Record<string, string>
}

export interface ResolvedRoute {
  options: HttpOptions
  protocol: Protocol
  route: Route
}

export interface ResolveRouteOptions extends Omit<ModelCallOptions, 'protocol'> {
  protocols: Protocol | readonly Protocol[]
}
