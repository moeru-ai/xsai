import type { BaseURLInput, HttpOptions, Protocol, Provider, ProviderModelId, ProviderModels, ResolvedRoute, ResolveRouteOptions, Route } from '../types'

import { XSAIError } from '@xsai/shared'

const TEMPLATE = /\$\{(\w+)(?::-([^}]*))?\}/g

export const mergeHeaders = <T extends string | undefined>(
  base?: Record<string, T>,
  override?: Record<string, T>,
): Record<string, T> => {
  const result: Record<string, T> = {}
  const keys = new Map<string, string>()
  for (const source of [base, override]) {
    if (source == null)
      continue
    for (const [key, value] of Object.entries(source)) {
      if (value === undefined)
        continue
      const lower = key.toLowerCase()
      const prev = keys.get(lower)
      if (prev != null && prev !== key)
        delete result[prev]
      keys.set(lower, key)
      result[key] = value
    }
  }
  return result
}

export const extractVariables = (values: readonly (string | undefined)[]): string[] | undefined => {
  const vars = new Set<string>()
  for (const value of values) {
    if (value == null)
      continue
    for (const match of value.matchAll(TEMPLATE))
      vars.add(match[1])
  }
  return vars.size === 0 ? undefined : [...vars]
}

const interpolate = (template: string, providerId: string, variables?: Record<string, string>): string =>
  template.replace(TEMPLATE, (_, name: string, fallback?: string) => {
    const value = variables?.[name]
    if (value !== undefined)
      return value
    if (fallback !== undefined)
      return fallback
    throw new XSAIError('invalid-input', `Missing variable ${name} for provider ${providerId}`)
  })

const applyQuery = (baseURL: string, query: Record<string, string>, providerId: string, variables?: Record<string, string>): string => {
  const url = new URL(baseURL)
  for (const [key, template] of Object.entries(query)) {
    if (!url.searchParams.has(key))
      url.searchParams.set(key, interpolate(template, providerId, variables))
  }
  return url.toString()
}

const buildHeaders = (
  route: Route,
  providerId: string,
  apiKey: string | undefined,
  callerHeaders: Record<string, string | undefined>,
  variables?: Record<string, string>,
): Record<string, string | undefined> => {
  const callerKeys = new Set(
    Object.entries(callerHeaders)
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key.toLowerCase()),
  )
  const headers: Record<string, string | undefined> = {}
  if (route.headers != null) {
    for (const [key, template] of Object.entries(route.headers)) {
      if (!callerKeys.has(key.toLowerCase()))
        headers[key] = interpolate(template, providerId, variables)
    }
  }
  if (route.auth != null && apiKey != null && apiKey !== '' && !callerKeys.has(route.auth.header.toLowerCase()))
    headers[route.auth.header] = `${route.auth.prefix ?? ''}${apiKey}`
  for (const [key, value] of Object.entries(callerHeaders)) {
    if (value !== undefined)
      headers[key] = value
  }
  return headers
}

const resolveBaseURLOverride = (baseURL: BaseURLInput | undefined, protocol: Protocol): string | undefined =>
  baseURL == null
    ? undefined
    : typeof baseURL === 'string' || baseURL instanceof URL
      ? baseURL.toString()
      : baseURL[protocol]?.toString()

const findRoute = <TModels extends ProviderModels>(
  provider: Provider<TModels>,
  model: ProviderModelId<TModels> | (string & {}),
  protocols: readonly string[],
  baseURL?: BaseURLInput,
): Route | undefined => {
  const known = Object.hasOwn(provider.models, model) ? provider.models[model] : undefined
  if (known != null) {
    const allowed = new Set(protocols)
    const match = Object.values(known.routes).find(route => route != null && allowed.has(route.protocol))
    if (match != null)
      return match
  }
  else if (provider.defaults != null) {
    const allowed = new Set(protocols)
    for (const [protocol, fallback] of Object.entries(provider.defaults)) {
      if (fallback != null && allowed.has(protocol))
        return { ...fallback, protocol }
    }
  }

  for (const protocol of protocols) {
    const override = resolveBaseURLOverride(baseURL, protocol)
    if (override != null)
      return { baseURL: override, protocol }
  }

  return undefined
}

export const resolveRoute = <TModels extends ProviderModels>(
  provider: Provider<TModels>,
  model: ProviderModelId<TModels> | (string & {}),
  options: ResolveRouteOptions,
): ResolvedRoute => {
  const protocols = typeof options.protocols === 'string' ? [options.protocols] : options.protocols
  const route = findRoute(provider, model, protocols, options.baseURL)
  if (route == null)
    throw new XSAIError('unsupported-protocol', `No ${protocols.join(' or ')} route for model ${model} on provider ${provider.id}`)

  const rawBaseURL = interpolate(resolveBaseURLOverride(options.baseURL, route.protocol) ?? route.baseURL, provider.id, options.variables)
  const baseURL = route.query == null ? rawBaseURL : applyQuery(rawBaseURL, route.query, provider.id, options.variables)
  const apiKey = typeof options.apiKey === 'function' ? options.apiKey() : options.apiKey
  const callerHeaders = typeof options.headers === 'function' ? options.headers() : (options.headers ?? {})
  const headers = buildHeaders(route, provider.id, apiKey, callerHeaders, options.variables)

  const httpOptions: HttpOptions = { baseURL, model }
  if (route.auth == null && apiKey !== undefined)
    httpOptions.apiKey = apiKey
  if (options.extraBody !== undefined)
    httpOptions.extraBody = options.extraBody
  if (options.fetch !== undefined)
    httpOptions.fetch = options.fetch
  if (Object.keys(headers).length > 0)
    httpOptions.headers = headers
  if (route.path !== undefined)
    httpOptions.path = route.path.replace(/^\/+/, '')

  return { options: httpOptions, protocol: route.protocol, route }
}
