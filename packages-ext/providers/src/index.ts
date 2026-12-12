import type {
  DecisionModel,
  EmbeddingModel,
  ImageModel,
  LanguageModel,
  ModelCatalog,
  SpeechModel,
  TranscriptionModel,
} from 'xsai'

import type {
  Adapter,
  Catalog,
  Modality,
  ModelCatalogAdapter,
  ProtocolAdapters,
  ProviderClient,
  ProviderInput,
  ProviderOptions,
  ProvidersClient,
  ProvidersOptions,
} from './types'

import { discoverProtocols } from './utils/discover'
import { createProvider as createCoreProvider, createProviders as createCoreProviders } from './utils/provider'

export type * from './types'
export { discoverProtocols } from './utils/discover'
export type { ModuleImporter } from './utils/discover'
export { CATALOG_URL, fetchCatalog } from './utils/fetch'
export type { CatalogCache, CatalogCacheEntry, FetchCatalogOptions } from './utils/fetch'
export { computeDefaults, DEFAULT_PATCHES, normalizeCatalog, normalizeProtocol, PROTOCOL_MAP } from './utils/normalize'
export type { NormalizeOptions } from './utils/normalize'
export { resolveRoute } from './utils/route'

export interface DefaultProtocols extends ProtocolAdapters {
  decision: { decisions: Adapter<DecisionModel>, systemone: Adapter<DecisionModel> }
  embed: { embeddings: Adapter<EmbeddingModel> }
  image: { generations: Adapter<ImageModel> }
  models: ModelCatalogAdapter<ModelCatalog>
  speech: { speech: Adapter<SpeechModel> }
  text: { chat: Adapter<LanguageModel>, messages: Adapter<LanguageModel>, responses: Adapter<LanguageModel> }
  transcription: { transcriptions: Adapter<TranscriptionModel> }
}

export type MergedProtocols<TProtocols extends ProtocolAdapters> = {
  [K in Modality]: [NonNullable<TProtocols[K]>] extends [never]
    ? DefaultProtocols[K]
    : NonNullable<TProtocols[K]> & Omit<DefaultProtocols[K], keyof NonNullable<TProtocols[K]>>
} & {
  models: [NonNullable<TProtocols['models']>] extends [never]
    ? DefaultProtocols['models']
    : NonNullable<TProtocols['models']>
}

export const createProvider = <
  TModel extends string = string,
  TProtocols extends ProtocolAdapters = DefaultProtocols,
>(
  input: ProviderInput<TModel>,
  options?: ProviderOptions<TProtocols>,
): ProviderClient<TModel, MergedProtocols<TProtocols>> =>
  createCoreProvider(input, options, discoverProtocols) as ProviderClient<TModel, MergedProtocols<TProtocols>>

export const createProviders = <
  TId extends string = string,
  TProtocols extends ProtocolAdapters = DefaultProtocols,
>(
  catalog: Catalog<TId>,
  options?: ProvidersOptions<TProtocols>,
): ProvidersClient<TId, MergedProtocols<TProtocols>> =>
  createCoreProviders(catalog, options, discoverProtocols) as ProvidersClient<TId, MergedProtocols<TProtocols>>
