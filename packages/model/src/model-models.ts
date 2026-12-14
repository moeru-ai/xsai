import type { HttpOptions } from '@xsai/shared'

import type { ModelCatalog, ModelCatalogEntry } from './model'

import { sendRequest } from '@xsai/shared'

declare module '@xsai/model' {
  interface ModelCatalogEntryProviderMetadata {
    models?: ModelsEntryMetadata
  }
}

export interface ModelsEntryMetadata {
  [key: string]: unknown
  created?: number
  ownedBy?: string
}

interface OpenAIModel {
  [key: string]: unknown
  created?: number
  id: string
  object?: string
  owned_by?: string
}

const modelEntry = ({ created, id, object: _object, owned_by, ...rest }: OpenAIModel): ModelCatalogEntry => ({
  id,
  providerMetadata: { models: { ...rest, created, ownedBy: owned_by } },
})

export const models = (options: Omit<HttpOptions, 'extraBody' | 'model' | 'path'>): ModelCatalog => ({
  list: async (catalogOptions = {}) => {
    const response = await sendRequest({ method: 'GET', path: 'models', signal: catalogOptions.signal }, options)
    const json = await response.json() as OpenAIModel[] | { data: OpenAIModel[] }
    return (Array.isArray(json) ? json : json.data).map(modelEntry)
  },
  retrieve: async (catalogOptions) => {
    const response = await sendRequest({ method: 'GET', path: `models/${encodeURIComponent(catalogOptions.id)}`, signal: catalogOptions.signal }, options)
    return modelEntry(await response.json() as OpenAIModel)
  },
})
