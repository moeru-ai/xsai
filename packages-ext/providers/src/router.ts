import type { Adapter, ApiKeyInput, Fetch, HeadersInput, OptionsTransform, Protocol, Provider, ResolvedRoute } from './types'

import { resolveRoute } from './route'

export type AdapterMap = Record<string, Adapter | undefined>

export type AdapterProtocol<TAdapters extends AdapterMap> = {
  [K in keyof TAdapters & string]: NonNullable<TAdapters[K]> extends Adapter ? K : never
}[keyof TAdapters & string]

export type AdapterReturn<TAdapters extends AdapterMap, TProtocol extends AdapterProtocol<TAdapters>>
  = NonNullable<TAdapters[TProtocol]> extends Adapter<infer TModel> ? TModel : never

export interface RouteCallOptions<TProtocol extends Protocol = Protocol> {
  apiKey?: ApiKeyInput
  baseURL?: string | URL
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: HeadersInput
  protocol?: TProtocol
  transform?: OptionsTransform
  variables?: Record<string, string>
}

export interface Router<TAdapters extends AdapterMap, TModel extends string = string> {
  <TProtocol extends AdapterProtocol<TAdapters>>(
    model: (string & {}) | TModel,
    options: RouteCallOptions<TProtocol> & { protocol: TProtocol },
  ): AdapterReturn<TAdapters, TProtocol>
  (
    model: (string & {}) | TModel,
    options?: RouteCallOptions<AdapterProtocol<TAdapters>>,
  ): AdapterReturn<TAdapters, AdapterProtocol<TAdapters>>
  resolve: (
    model: (string & {}) | TModel,
    options?: RouteCallOptions<AdapterProtocol<TAdapters>>,
  ) => ResolvedRoute
}

export interface RouterOptions<TAdapters extends AdapterMap> {
  adapters: TAdapters
  apiKey?: ApiKeyInput
  baseURL?: string | URL
  extraBody?: Record<string, unknown>
  fetch?: Fetch
  headers?: HeadersInput
  /** Protocol preference order. Defaults to `Object.keys(adapters)`. */
  protocols?: readonly NoInfer<AdapterProtocol<TAdapters>>[]
  transform?: OptionsTransform
  variables?: Record<string, string>
}

const resolveHeaders = (base?: HeadersInput, override?: HeadersInput): Record<string, string | undefined> | undefined => {
  if (base === undefined && override === undefined)
    return undefined
  const baseValue = typeof base === 'function' ? base() : base
  const overrideValue = typeof override === 'function' ? override() : override
  return { ...baseValue, ...overrideValue }
}

const mergeRecord = <T>(base?: Record<string, T>, override?: Record<string, T>): Record<string, T> | undefined => {
  if (base === undefined && override === undefined)
    return undefined
  return { ...base, ...override }
}

/**
 * Creates a protocol router for a provider using caller-injected xsAI adapters.
 * Only the adapters you pass in `options.adapters` are bundled.
 */
export const createRouter = <TAdapters extends AdapterMap, TModel extends string = string>(
  provider: Provider<TModel>,
  options: RouterOptions<TAdapters>,
): Router<TAdapters, TModel> => {
  const defaultProtocols = (options.protocols ?? Object.keys(options.adapters)) as readonly AdapterProtocol<TAdapters>[]

  const resolve = (
    model: (string & {}) | TModel,
    callOptions: RouteCallOptions<AdapterProtocol<TAdapters>> = {},
  ): ResolvedRoute => resolveRoute(provider, model, {
    apiKey: callOptions.apiKey ?? options.apiKey,
    baseURL: callOptions.baseURL ?? options.baseURL,
    extraBody: mergeRecord(options.extraBody, callOptions.extraBody),
    fetch: callOptions.fetch ?? options.fetch,
    headers: resolveHeaders(options.headers, callOptions.headers),
    protocols: callOptions.protocol === undefined ? defaultProtocols : [callOptions.protocol],
    transform: callOptions.transform ?? options.transform,
    variables: mergeRecord(options.variables, callOptions.variables),
  })

  const router = (
    model: (string & {}) | TModel,
    callOptions: RouteCallOptions<AdapterProtocol<TAdapters>> = {},
  ) => {
    const resolved = resolve(model, callOptions)
    const adapter = options.adapters[resolved.protocol]
    if (adapter === undefined)
      throw new Error(`No adapter registered for protocol ${resolved.protocol}`)
    return adapter(resolved.options)
  }

  return Object.assign(router, { resolve }) as Router<TAdapters, TModel>
}
