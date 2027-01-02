import type { SpeechModel as AudioSpeechModel, TranscriptionModel as AudioTranscriptionModel } from '@xsai/audio'
import type { DecisionModel as DecideModel } from '@xsai/decide'
import type { EmbeddingModel as EmbedModel } from '@xsai/embed'
import type { ImageModel as GenImageModel } from '@xsai/image'
import type { ModelCatalog as ModelListCatalog } from '@xsai/model'
import type { LanguageModel as TextLanguageModel } from '@xsai/text'
import type {
  DecisionModel as XsaiDecisionModel,
  EmbeddingModel as XsaiEmbeddingModel,
  ImageModel as XsaiImageModel,
  LanguageModel as XsaiLanguageModel,
  ModelCatalog as XsaiModelCatalog,
  SpeechModel as XsaiSpeechModel,
  TranscriptionModel as XsaiTranscriptionModel,
} from 'xsai'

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
  decision: {
    decisions: Adapter<FallbackModel<DecideModel, XsaiDecisionModel>>
    systemone: Adapter<FallbackModel<DecideModel, XsaiDecisionModel>>
  }
  embed: { embeddings: Adapter<FallbackModel<EmbedModel, XsaiEmbeddingModel>> }
  image: { generations: Adapter<FallbackModel<GenImageModel, XsaiImageModel>> }
  models: ModelCatalogAdapter<FallbackModel<ModelListCatalog, XsaiModelCatalog>>
  speech: { speech: Adapter<FallbackModel<AudioSpeechModel, XsaiSpeechModel>> }
  text: {
    chat: Adapter<FallbackModel<TextLanguageModel, XsaiLanguageModel>>
    generateContent: Adapter<FallbackModel<TextLanguageModel, XsaiLanguageModel>>
    messages: Adapter<FallbackModel<TextLanguageModel, XsaiLanguageModel>>
    responses: Adapter<FallbackModel<TextLanguageModel, XsaiLanguageModel>>
  }
  transcription: { transcriptions: Adapter<FallbackModel<AudioTranscriptionModel, XsaiTranscriptionModel>> }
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

type FallbackModel<TSub, TUmbrella>
  = unknown extends TSub
    ? unknown extends TUmbrella ? unknown : TUmbrella
    : TSub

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
