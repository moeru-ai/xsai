import type { Fetch, Promisable } from '@xsai/shared'

import type { Provider } from '../types'
import type { NormalizeOptions } from './normalize'

import { normalizeCatalog } from './normalize'

export const CATALOG_URL = 'https://models.dev/experimental/v2.0/api.json'

export interface CatalogCache {
  get: () => Promisable<CatalogCacheEntry | undefined>
  set: (entry: CatalogCacheEntry) => Promisable<void>
}

export interface CatalogCacheEntry {
  etag?: string
  providers: Record<string, Provider>
}

export interface FetchCatalogOptions extends NormalizeOptions {
  cache?: CatalogCache
  fetch?: Fetch
  signal?: AbortSignal
  staleOnError?: boolean
  url?: string | URL
}

export const fetchCatalog = async (options: FetchCatalogOptions = {}): Promise<Record<string, Provider>> => {
  const cached = options.cache == null ? undefined : await options.cache.get()
  const url = new URL(options.url ?? CATALOG_URL)
  if (options.url == null && options.types != null && options.types.length > 0)
    url.searchParams.set('type', options.types.join(','))

  let fresh: CatalogCacheEntry | undefined
  try {
    const request = new Request(url, {
      headers: cached?.etag == null ? undefined : { 'If-None-Match': cached.etag },
      signal: options.signal,
    })
    const response = await (options.fetch ?? fetch)(request)

    if (response.status === 304) {
      if (cached == null)
        throw new Error('Unexpected HTTP 304 without cached catalog')
      return cached.providers
    }
    if (!response.ok)
      throw new Error(`Failed to fetch ${url.toString()}: HTTP ${response.status}`)

    fresh = {
      etag: response.headers.get('etag') ?? undefined,
      providers: normalizeCatalog(await response.json(), options),
    }
  }
  catch (error) {
    if (options.staleOnError === true && cached != null && options.signal?.aborted !== true)
      return cached.providers
    throw error
  }

  if (options.cache != null)
    await options.cache.set(fresh)
  return fresh.providers
}
