import type {
  Adapter,
  ApiKeyInput,
  Fetch,
  HeadersInput,
  Model,
  OptionsTransform,
  Protocol,
  Provider,
  ResolvedRoute,
} from './types'

import { resolveRoute } from './route'

export interface ModelCallOptions<TProtocol extends Protocol = Protocol> {
  apiKey?: ApiKeyInput
  baseURL?: string | URL
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: HeadersInput
  protocol?: TProtocol
  transform?: OptionsTransform
  variables?: Record<string, string>
}

export type ProtocolKey<TProtocols extends ProtocolMap> = {
  [K in keyof TProtocols & string]: NonNullable<TProtocols[K]> extends Adapter ? K : never
}[keyof TProtocols & string]

export type ProtocolMap = Record<string, Adapter | undefined>

export type ProtocolReturn<TProtocols extends ProtocolMap, TKey extends ProtocolKey<TProtocols>>
  = NonNullable<TProtocols[TKey]> extends Adapter<infer TModel> ? TModel : never

export interface ProviderClient<TProtocols extends ProtocolMap, TModel extends string = string> {
  <TProtocol extends ProtocolKey<TProtocols>>(
    model: (string & {}) | TModel,
    options: ModelCallOptions<TProtocol> & { protocol: TProtocol },
  ): ProtocolReturn<TProtocols, TProtocol>
  (
    model: (string & {}) | TModel,
    options?: ModelCallOptions<ProtocolKey<TProtocols>>,
  ): ProtocolReturn<TProtocols, ProtocolKey<TProtocols>>
  models: () => Model[]
  provider: Provider<TModel>
  resolve: (
    model: (string & {}) | TModel,
    options?: ModelCallOptions<ProtocolKey<TProtocols>>,
  ) => ResolvedRoute
}

export interface ProviderClientOptions<TProtocols extends ProtocolMap> {
  apiKey?: ApiKeyInput
  baseURL?: string | URL
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: HeadersInput
  protocols: TProtocols
  transform?: OptionsTransform
  variables?: Record<string, string>
}

export const resolveHeaders = (
  base?: HeadersInput,
  override?: HeadersInput,
): Record<string, string | undefined> | undefined => {
  if (base === undefined && override === undefined)
    return undefined
  const baseValue = typeof base === 'function' ? base() : base
  const overrideValue = typeof override === 'function' ? override() : override
  return { ...baseValue, ...overrideValue }
}

export const mergeRecord = <T>(
  base?: Record<string, T>,
  override?: Record<string, T>,
): Record<string, T> | undefined => {
  if (base === undefined && override === undefined)
    return undefined
  return { ...base, ...override }
}

export const supportedProtocolKeys = <TProtocols extends ProtocolMap>(
  protocols: TProtocols,
): readonly ProtocolKey<TProtocols>[] =>
  Object.keys(protocols).filter((key): key is ProtocolKey<TProtocols> => protocols[key] !== undefined)

const filterRecordByKeys = <T>(
  record: Partial<Record<Protocol, T>> | undefined,
  allowed: ReadonlySet<string>,
): Partial<Record<Protocol, T>> => {
  const result: Partial<Record<Protocol, T>> = {}
  if (record === undefined)
    return result
  for (const [protocol, entry] of Object.entries(record)) {
    if (entry !== undefined && allowed.has(protocol))
      result[protocol] = entry
  }
  return result
}

/** Filters a provider's models and defaults down to routes handled by `allowed`. */
export const filterProviderByProtocols = <TModel extends string>(
  provider: Provider<TModel>,
  allowed: ReadonlySet<string>,
): Provider<TModel> | undefined => {
  const models: Record<string, Model> = {}
  for (const [id, model] of Object.entries<Model>(provider.models)) {
    const routes = filterRecordByKeys(model.routes, allowed)
    if (Object.keys(routes).length > 0)
      models[id] = { ...model, routes }
  }

  const defaults = filterRecordByKeys(provider.defaults, allowed)
  const hasDefaults = Object.keys(defaults).length > 0
  if (Object.keys(models).length === 0 && !hasDefaults)
    return undefined

  return {
    ...provider,
    defaults: hasDefaults ? defaults : undefined,
    models,
  }
}

/**
 * Binds a single `Provider` to caller-supplied protocol adapters (`chat`, `responses`,
 * `messages`, `embeddings`, `speech`, `transcriptions`, `generations`, `decisions`,
 * or any custom protocol factory).
 */
export const createProvider = <TProtocols extends ProtocolMap, TModel extends string = string>(
  provider: Provider<TModel>,
  options: ProviderClientOptions<TProtocols>,
): ProviderClient<TProtocols, TModel> => {
  const defaultProtocols = supportedProtocolKeys(options.protocols)
  const allowed = new Set<string>(defaultProtocols)
  const filtered = filterProviderByProtocols(provider, allowed) ?? {
    ...provider,
    defaults: undefined,
    models: {} as Record<TModel, Model>,
  }

  const resolve = (
    model: (string & {}) | TModel,
    callOptions: ModelCallOptions<ProtocolKey<TProtocols>> = {},
  ): ResolvedRoute => resolveRoute(filtered, model, {
    apiKey: callOptions.apiKey ?? options.apiKey,
    baseURL: callOptions.baseURL ?? options.baseURL,
    extraBody: mergeRecord(options.extraBody, callOptions.extraBody),
    fetch: callOptions.fetch ?? options.fetch,
    headers: resolveHeaders(options.headers, callOptions.headers),
    protocols: callOptions.protocol === undefined ? defaultProtocols : [callOptions.protocol],
    transform: callOptions.transform ?? options.transform,
    variables: mergeRecord(options.variables, callOptions.variables),
  })

  const client = (
    model: (string & {}) | TModel,
    callOptions: ModelCallOptions<ProtocolKey<TProtocols>> = {},
  ) => {
    const resolved = resolve(model, callOptions)
    const adapter = options.protocols[resolved.protocol]
    if (adapter === undefined)
      throw new Error(`No adapter registered for protocol ${resolved.protocol}`)
    return adapter(resolved.options)
  }

  return Object.assign(client, {
    models: () => Object.values<Model>(filtered.models),
    provider: filtered,
    resolve,
  }) as ProviderClient<TProtocols, TModel>
}
