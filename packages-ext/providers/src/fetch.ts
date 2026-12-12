import type { NormalizeOptions } from './normalize'
import type { Fetch, KnownProtocol, ModelType, Protocol, Provider } from './types'

import { normalizeCatalog, PROTOCOL_TYPES } from './normalize'

export const CATALOG_URL = 'https://models.dev/experimental/v2.0/api.json'

export interface CatalogCache {
  get: () => CatalogCacheEntry | Promise<CatalogCacheEntry | undefined> | undefined
  set: (entry: CatalogCacheEntry) => Promise<void> | void
}

export interface CatalogCacheEntry {
  etag?: string
  providers: Record<string, Provider>
}

export interface FetchCatalogOptions extends NormalizeOptions {
  etag?: string
  fetch?: Fetch
  signal?: AbortSignal
  url?: string | URL
}

export interface FetchCatalogResponse {
  etag?: string
  providers: Record<string, Provider>
  updated: boolean
}

const inferTypes = (protocols: readonly Protocol[] | undefined): readonly ModelType[] | undefined => {
  if (protocols === undefined || protocols.length === 0)
    return undefined
  const types = new Set<ModelType>()
  for (const protocol of protocols) {
    const modelType = PROTOCOL_TYPES[protocol as KnownProtocol]
    // Unknown/custom protocols (e.g. `interactions`) may belong to any upstream type; skip `?type=`.
    if (modelType === undefined)
      return undefined
    types.add(modelType)
  }
  return [...types]
}

const resolveCatalogURL = (options: FetchCatalogOptions): URL => {
  if (options.url !== undefined)
    return new URL(options.url)
  const url = new URL(CATALOG_URL)
  const types = options.types ?? inferTypes(options.protocols)
  if (types !== undefined && types.length > 0)
    url.searchParams.set('type', types.join(','))
  return url
}

/**
 * Low-level HTTP fetch for the models.dev v2 catalog with ETag revalidation.
 * Returns `null` on HTTP 304 (Not Modified).
 */
export const fetchCatalogWithEtag = async (
  options: FetchCatalogOptions = {},
): Promise<CatalogCacheEntry | null> => {
  const url = resolveCatalogURL(options)
  const request = new Request(url, {
    headers: options.etag === undefined ? undefined : { 'If-None-Match': options.etag },
    signal: options.signal,
  })
  const response = await (options.fetch ?? globalThis.fetch)(request)

  if (response.status === 304)
    return null
  if (!response.ok)
    throw new Error(`Failed to fetch ${url.toString()}: HTTP ${response.status}`)

  const providers = normalizeCatalog(await response.json(), options)
  return { etag: response.headers.get('etag') ?? undefined, providers }
}

/**
 * Fetches and normalizes the models.dev v2 catalog, returning providers directly.
 * Pass `cache` to enable ETag revalidation and persistence without manual 304 handling.
 */
export const fetchCatalog = async (
  options: Omit<FetchCatalogOptions, 'etag'> & { cache?: CatalogCache } = {},
): Promise<Record<string, Provider>> => {
  const cached = options.cache === undefined ? undefined : await options.cache.get()
  const fresh = await fetchCatalogWithEtag({
    ...options,
    etag: cached?.etag,
  })
  if (fresh === null) {
    if (cached === undefined)
      throw new Error('Unexpected HTTP 304 without cached catalog')
    return cached.providers
  }
  if (options.cache !== undefined)
    await options.cache.set(fresh)
  return fresh.providers
}
