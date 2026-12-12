import type { Fetch, HttpOptions } from '@xsai/shared'

import type { Protocol } from './models-dev'
import type { BaseURLInput, Provider, ProvidersData, Route } from './provider'

declare module '@xsai/shared' {
  interface XSAIErrorCauseMap {
    'unsupported-protocol': undefined
  }
}

export type { Fetch, HttpOptions }

export type Adapter<TModel = unknown> = (options: HttpOptions) => TModel

export type ApiKeyInput = (() => string | undefined) | string

export type HeadersInput = (() => Record<string, string | undefined>) | Record<string, string | undefined>

export type Modality = 'decision' | 'embed' | 'image' | 'speech' | 'text' | 'transcription'

export type ModalityMethods<TModel extends string, TProtocols extends ProtocolAdapters> = {
  [K in Modality]: (
    model: TModel,
    options?: ModelCallOptions<ProtocolKeys<TProtocols[K]>>,
  ) => ProtocolReturn<TProtocols[K]>
}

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
  TModel extends string = string,
  TProtocols extends ProtocolAdapters = ProtocolAdapters,
> = ModalityMethods<(string & {}) | TModel, TProtocols> & {
  readonly data: Provider<TModel>
  models: (options?: Omit<ModelCallOptions, 'extraBody' | 'protocol'>) => ModelCatalogReturn<TProtocols['models']>
  resolve: (model: (string & {}) | TModel, options: ResolveRouteOptions) => ResolvedRoute
}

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
  TId extends string = string,
  TProtocols extends ProtocolAdapters = ProtocolAdapters,
> = ModalityMethods<`${TId}/${string}` | (string & {}), TProtocols> & {
  readonly data: ProvidersData<TId>
  models: (
    providerId: (string & {}) | TId,
    options?: Omit<ModelCallOptions, 'extraBody' | 'protocol'>,
  ) => ModelCatalogReturn<TProtocols['models']>
  resolve: (model: `${TId}/${string}` | (string & {}), options: ResolveRouteOptions) => ResolvedRoute
}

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
