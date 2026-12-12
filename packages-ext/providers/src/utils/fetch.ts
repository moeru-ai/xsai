import type { Fetch, Promisable } from '@xsai/shared'

import type { Provider } from '../types'
import type { NormalizeOptions } from './normalize'

import { HttpError, XSAIError } from '@xsai/shared'

import { normalizeModelsDev } from './normalize'

export const MODELS_DEV_URL = 'https://models.dev/experimental/v2.0/api.json'

export interface FetchModelsDevOptions extends NormalizeOptions {
  cache?: ModelsDevCache
  fetch?: Fetch
  signal?: AbortSignal
  staleOnError?: boolean
  url?: string | URL
}

export interface ModelsDevCache {
  get: () => Promisable<ModelsDevCacheEntry | undefined>
  set: (entry: ModelsDevCacheEntry) => Promisable<void>
}

export interface ModelsDevCacheEntry {
  etag?: string
  providers: Record<string, Provider>
}

export const fetchModelsDev = async (options: FetchModelsDevOptions = {}): Promise<Record<string, Provider>> => {
  const cached = await options.cache?.get()
  const url = new URL(options.url ?? MODELS_DEV_URL)
  if (options.url == null && options.types != null && options.types.length > 0)
    url.searchParams.set('type', options.types.join(','))

  let fresh: ModelsDevCacheEntry | undefined
  try {
    const request = new Request(url, {
      headers: cached?.etag == null ? undefined : { 'If-None-Match': cached.etag },
      signal: options.signal,
    })
    const response = await (options.fetch ?? fetch)(request).catch((cause: unknown): never => {
      options.signal?.throwIfAborted()
      throw new XSAIError('network-error', `request to ${url.toString()} failed`, {
        cause: cause ?? new Error('fetch rejected without a reason'),
      })
    })

    if (response.status === 304) {
      if (cached == null)
        throw new XSAIError('invalid-response', 'Unexpected HTTP 304 without cached models.dev data')
      return cached.providers
    }
    if (!response.ok)
      throw new HttpError({ body: await response.text(), headers: response.headers, status: response.status })

    let providers: Record<string, Provider>
    try {
      providers = normalizeModelsDev(await response.json(), options)
    }
    catch (cause) {
      options.signal?.throwIfAborted()
      if (XSAIError.isInstance(cause))
        throw cause
      throw new XSAIError('invalid-response', `Failed to parse models.dev response from ${url.toString()}`, { cause })
    }

    fresh = {
      etag: response.headers.get('etag') ?? undefined,
      providers,
    }
  }
  catch (error) {
    if (options.staleOnError === true && cached != null && options.signal?.aborted !== true)
      return cached.providers
    throw error
  }

  await options.cache?.set(fresh)
  return fresh.providers
}
