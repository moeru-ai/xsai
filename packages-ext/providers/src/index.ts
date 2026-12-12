import type { SpeechModel, TranscriptionModel } from '@xsai/audio'
import type { DecisionModel } from '@xsai/decide'
import type { EmbeddingModel } from '@xsai/embed'
import type { ImageModel } from '@xsai/image'
import type { ModelCatalog } from '@xsai/model'
import type { LanguageModel } from '@xsai/text'

import type {
  Adapter,
  Modality,
  ModelCatalogAdapter,
  ProtocolAdapters,
  ProviderClient,
  ProviderInput,
  ProviderModels,
  ProviderOptions,
  ProvidersClient,
  ProvidersData,
  ProvidersOptions,
} from './types'

import { discoverProtocols } from './utils/discover'
import { createProvider as createCoreProvider, createProviders as createCoreProviders } from './utils/provider'

export type * from './types'
export { discoverProtocols } from './utils/discover'
export type { ModuleImporter } from './utils/discover'
export { fetchModelsDev, MODELS_DEV_URL } from './utils/fetch'
export type { FetchModelsDevOptions, ModelsDevCache, ModelsDevCacheEntry } from './utils/fetch'
export { computeDefaults, DEFAULT_PATCHES, normalizeModelsDev, normalizeProtocol, PROTOCOL_MAP } from './utils/normalize'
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
  TModels extends ProviderModels = ProviderModels,
  TProtocols extends ProtocolAdapters = DefaultProtocols,
>(
  input: ProviderInput<TModels>,
  options?: ProviderOptions<TProtocols>,
): ProviderClient<TModels, MergedProtocols<TProtocols>> =>
  createCoreProvider(input, options, discoverProtocols) as ProviderClient<TModels, MergedProtocols<TProtocols>>

export const createProviders = <
  TData extends ProvidersData = ProvidersData,
  TProtocols extends ProtocolAdapters = DefaultProtocols,
>(
  data: TData,
  options?: ProvidersOptions<TProtocols>,
): ProvidersClient<TData, MergedProtocols<TProtocols>> =>
  createCoreProviders(data, options, discoverProtocols) as ProvidersClient<TData, MergedProtocols<TProtocols>>
