import type { CatalogCache, CatalogCacheEntry } from './fetch'
import type { NormalizeOptions } from './normalize'
import type { ModelCallOptions, ProtocolKey, ProtocolMap, ProtocolReturn } from './provider'
import type {
  ApiKeyInput,
  Fetch,
  HeadersInput,
  Model,
  OptionsTransform,
  Provider,
  ResolvedRoute,
} from './types'

import { discoverProtocols } from './discover'
import { fetchCatalogWithEtag } from './fetch'
import {
  filterProviderByProtocols,
  mergeRecord,
  resolveHeaders,
  supportedProtocolKeys,
} from './provider'
import { resolveRoute } from './route'

export interface ProvidersOptions<TProtocols extends ProtocolMap = ProtocolMap>
  extends Pick<NormalizeOptions, 'description' | 'patches' | 'slim' | 'strict' | 'types'> {
  apiKey?: ApiKeyInput
  cache?: CatalogCache
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: HeadersInput
  /**
   * Supported protocol adapters. When omitted, `load()` and `refresh()` automatically
   * discover installed `xsai` / `@xsai/*` packages with silent fallback.
   */
  protocols?: TProtocols
  /** Initial static or custom providers (preserved across `refresh()`). */
  providers?: readonly Provider[] | Record<string, Provider>
  transform?: OptionsTransform
  url?: string | URL
  variables?: Record<string, string>
}

export interface ProvidersRegistry<TProtocols extends ProtocolMap = ProtocolMap> {
  delete: (providerId: string) => boolean
  get: (providerId: string) => Provider | undefined
  list: () => Provider[]
  /** Loads providers from `cache.get()` (and discovers protocols if omitted) without network requests. */
  load: () => Promise<boolean>
  model: {
    <TProtocol extends ProtocolKey<TProtocols>>(
      providerId: string,
      modelId: string,
      options: ModelCallOptions<TProtocol> & { protocol: TProtocol },
    ): ProtocolReturn<TProtocols, TProtocol>
    (
      providerId: string,
      modelId: string,
      options?: ModelCallOptions<ProtocolKey<TProtocols>>,
    ): ProtocolReturn<TProtocols, ProtocolKey<TProtocols>>
  }
  models: (providerId?: string) => Model[]
  /**
   * Revalidates the models.dev v2 catalog with ETag support (and discovers protocols if omitted).
   * Returns `true` if updated, `false` on HTTP 304. Throws on network/HTTP errors while keeping existing data intact.
   */
  refresh: (options?: RefreshOptions) => Promise<boolean>
  resolve: (
    providerId: string,
    modelId: string,
    options?: ModelCallOptions<ProtocolKey<TProtocols>>,
  ) => ResolvedRoute
  set: (provider: Provider) => void
}

export interface RefreshOptions {
  fetch?: Fetch
  /** Bypasses cached ETag and fetches a fresh catalog. */
  force?: boolean
  signal?: AbortSignal
}

const isPromiseLike = <T>(value: PromiseLike<T> | T): value is PromiseLike<T> =>
  value != null && typeof value === 'object' && 'then' in value && typeof value.then === 'function'

const toProviderList = (input?: readonly Provider[] | Record<string, Provider>): readonly Provider[] => {
  if (input === undefined)
    return []
  return Array.isArray(input) ? (input as readonly Provider[]) : Object.values(input)
}

/**
 * Creates a protocol-aware provider registry supporting static snapshots, custom providers,
 * automatic xsAI package discovery, optional cache hydration, and model creation.
 */
export const createProviders = <TProtocols extends ProtocolMap = ProtocolMap>(
  options: ProvidersOptions<TProtocols> = {},
): ProvidersRegistry<TProtocols> => {
  let activeProtocols: ProtocolMap = options.protocols ?? {}
  let defaultProtocols = supportedProtocolKeys(activeProtocols)
  let allowed = new Set<string>(defaultProtocols)
  let protocolsReady = options.protocols !== undefined

  const rawCustom = new Map<string, Provider>()
  let rawCatalog: Record<string, Provider> = {}
  let custom = new Map<string, Provider>()
  let catalog = new Map<string, Provider>()
  let etag: string | undefined
  let cacheLoaded = false

  const indexFiltered = (providers: Iterable<Provider>): Map<string, Provider> => {
    const map = new Map<string, Provider>()
    for (const provider of providers) {
      const filtered = protocolsReady ? filterProviderByProtocols(provider, allowed) : provider
      if (filtered !== undefined)
        map.set(filtered.id, filtered)
    }
    return map
  }

  const reindex = (): void => {
    custom = indexFiltered(rawCustom.values())
    catalog = indexFiltered(Object.values(rawCatalog))
  }

  const ensureProtocols = async (): Promise<void> => {
    if (protocolsReady)
      return
    activeProtocols = await discoverProtocols()
    defaultProtocols = supportedProtocolKeys(activeProtocols)
    allowed = new Set<string>(defaultProtocols)
    protocolsReady = true
    reindex()
  }

  const applyCacheEntry = (entry: CatalogCacheEntry | undefined): boolean => {
    cacheLoaded = true
    if (entry === undefined)
      return false
    etag = entry.etag
    rawCatalog = entry.providers
    catalog = indexFiltered(Object.values(rawCatalog))
    return true
  }

  for (const provider of toProviderList(options.providers))
    rawCustom.set(provider.id, provider)
  custom = indexFiltered(rawCustom.values())

  // Hydrate synchronously when `cache.get()` returns a direct value (e.g. localStorage or readFileSync).
  if (options.cache !== undefined) {
    const initial = options.cache.get()
    if (!isPromiseLike(initial))
      applyCacheEntry(initial)
  }

  const get = (providerId: string): Provider | undefined =>
    custom.get(providerId) ?? catalog.get(providerId)

  const list = (): Provider[] => {
    const merged = new Map<string, Provider>(catalog)
    for (const [id, provider] of custom)
      merged.set(id, provider)
    return [...merged.values()].toSorted((a, b) => a.id.localeCompare(b.id))
  }

  const models = (providerId?: string): Model[] => {
    if (providerId !== undefined)
      return Object.values(get(providerId)?.models ?? {})
    return list().flatMap(provider => Object.values(provider.models))
  }

  const set = (provider: Provider): void => {
    rawCustom.set(provider.id, provider)
    const filtered = protocolsReady ? filterProviderByProtocols(provider, allowed) : provider
    if (filtered === undefined)
      custom.delete(provider.id)
    else
      custom.set(filtered.id, filtered)
  }

  const del = (providerId: string): boolean => {
    rawCustom.delete(providerId)
    delete rawCatalog[providerId]
    const removedCustom = custom.delete(providerId)
    const removedCatalog = catalog.delete(providerId)
    return removedCustom || removedCatalog
  }

  const load = async (): Promise<boolean> => {
    await ensureProtocols()
    if (options.cache === undefined)
      return false
    return applyCacheEntry(await options.cache.get())
  }

  const refresh = async (refreshOptions: RefreshOptions = {}): Promise<boolean> => {
    await ensureProtocols()
    if (!cacheLoaded && options.cache !== undefined)
      applyCacheEntry(await options.cache.get())

    const fresh = await fetchCatalogWithEtag({
      description: options.description,
      etag: refreshOptions.force === true ? undefined : etag,
      fetch: refreshOptions.fetch ?? options.fetch,
      patches: options.patches,
      protocols: defaultProtocols,
      signal: refreshOptions.signal,
      slim: options.slim,
      strict: options.strict,
      types: options.types,
      url: options.url,
    })

    if (fresh === null)
      return false

    etag = fresh.etag
    rawCatalog = fresh.providers
    catalog = indexFiltered(Object.values(rawCatalog))
    if (options.cache !== undefined)
      await options.cache.set(fresh)
    return true
  }

  const resolve = (
    providerId: string,
    modelId: string,
    callOptions: ModelCallOptions<ProtocolKey<TProtocols>> = {},
  ): ResolvedRoute => {
    const provider = get(providerId)
    if (provider === undefined)
      throw new Error(`Unknown provider ${providerId}`)

    return resolveRoute(provider, modelId, {
      apiKey: callOptions.apiKey ?? options.apiKey,
      baseURL: callOptions.baseURL,
      extraBody: mergeRecord(options.extraBody, callOptions.extraBody),
      fetch: callOptions.fetch ?? options.fetch,
      headers: resolveHeaders(options.headers, callOptions.headers),
      protocols: callOptions.protocol === undefined ? defaultProtocols : [callOptions.protocol],
      transform: callOptions.transform ?? options.transform,
      variables: mergeRecord(options.variables, callOptions.variables),
    })
  }

  const model = (
    providerId: string,
    modelId: string,
    callOptions: ModelCallOptions<ProtocolKey<TProtocols>> = {},
  ) => {
    const resolved = resolve(providerId, modelId, callOptions)
    const adapter = activeProtocols[resolved.protocol]
    if (adapter === undefined)
      throw new Error(`No adapter registered for protocol ${resolved.protocol}`)
    return adapter(resolved.options)
  }

  return {
    delete: del,
    get,
    list,
    load,
    model: model as ProvidersRegistry<TProtocols>['model'],
    models,
    refresh,
    resolve,
    set,
  }
}
