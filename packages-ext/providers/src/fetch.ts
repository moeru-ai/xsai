import type { NormalizeOptions } from './normalize'
import type { Fetch, Provider } from './types'

import { normalizeCatalog } from './normalize'

export const CATALOG_URL = 'https://models.dev/experimental/v2.0/api.json'

export interface FetchCatalogOptions extends NormalizeOptions {
  etag?: string
  fetch?: Fetch
  signal?: AbortSignal
  url?: string | URL
}

export type FetchCatalogResult
  = | { etag?: string, notModified: false, providers: Record<string, Provider> }
    | { notModified: true }

const resolveCatalogURL = (options: FetchCatalogOptions): URL => {
  if (options.url !== undefined)
    return new URL(options.url)
  const url = new URL(CATALOG_URL)
  if (options.types !== undefined && options.types.length > 0)
    url.searchParams.set('type', options.types.join(','))
  return url
}

/**
 * Fetches and normalizes the models.dev v2 catalog.
 * Pass the `etag` of a previous result to get `{ notModified: true }` when unchanged.
 */
export const fetchCatalog = async (options: FetchCatalogOptions = {}): Promise<FetchCatalogResult> => {
  const url = resolveCatalogURL(options)
  const request = new Request(url, {
    headers: options.etag === undefined ? undefined : { 'If-None-Match': options.etag },
    signal: options.signal,
  })
  const response = await (options.fetch ?? globalThis.fetch)(request)

  if (response.status === 304)
    return { notModified: true }
  if (!response.ok)
    throw new Error(`Failed to fetch ${url.toString()}: HTTP ${response.status}`)

  const providers = normalizeCatalog(await response.json(), options)
  return { etag: response.headers.get('etag') ?? undefined, notModified: false, providers }
}
