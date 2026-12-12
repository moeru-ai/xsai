import type { HttpOptions, Provider, ResolvedRoute, ResolveRouteOptions, Route } from './types'

const TEMPLATE = /\$\{(\w+)\}/g

const interpolate = (template: string, providerId: string, variables?: Record<string, string>): string =>
  template.replace(TEMPLATE, (_, name: string) => {
    const value = variables?.[name]
    if (value === undefined)
      throw new Error(`Missing variable ${name} for provider ${providerId}`)
    return value
  })

const hasHeader = (headers: Record<string, string | undefined>, name: string): boolean => {
  const lower = name.toLowerCase()
  return Object.entries(headers).some(([key, value]) => key.toLowerCase() === lower && value !== undefined)
}

const applyQuery = (baseURL: string | URL, query: Record<string, string>, providerId: string, variables?: Record<string, string>): string => {
  const url = new URL(baseURL.toString())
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
  const headers: Record<string, string | undefined> = {}
  if (route.headers !== undefined) {
    for (const [key, template] of Object.entries(route.headers))
      headers[key] = interpolate(template, providerId, variables)
  }
  if (route.auth !== undefined && apiKey !== undefined && apiKey !== '' && !hasHeader(callerHeaders, route.auth.header))
    headers[route.auth.header] = `${route.auth.prefix ?? ''}${apiKey}`
  return Object.assign(headers, callerHeaders)
}

const findRoute = <TModel extends string>(
  provider: Provider<TModel>,
  model: (string & {}) | TModel,
  protocols: readonly string[],
): Route | undefined => {
  const known = Object.hasOwn(provider.models, model) ? provider.models[model as TModel] : undefined
  if (known !== undefined) {
    // Prefer the model's native protocol declaration order, selecting the first supported by caller.
    const allowed = new Set(protocols)
    for (const [protocol, route] of Object.entries(known.routes)) {
      if (route !== undefined && allowed.has(protocol))
        return route
    }
    return undefined
  }

  for (const protocol of protocols) {
    const fallback = provider.defaults?.[protocol]
    if (fallback !== undefined)
      return { ...fallback, protocol }
  }
  return undefined
}

/**
 * Resolves a route for `model` using model-native protocol order (falling back to `provider.defaults`
 * for unlisted models), and produces ready-to-use `HttpOptions` for any xsAI adapter.
 */
export const resolveRoute = <TModel extends string>(
  provider: Provider<TModel>,
  model: (string & {}) | TModel,
  options: ResolveRouteOptions,
): ResolvedRoute => {
  const protocols = typeof options.protocols === 'string' ? [options.protocols] : options.protocols
  const route = findRoute(provider, model, protocols)
  if (route === undefined)
    throw new Error(`No ${protocols.join(' or ')} route for model ${model} on provider ${provider.id}`)

  const rawBaseURL = options.baseURL ?? interpolate(route.baseURL, provider.id, options.variables)
  const baseURL = route.query === undefined
    ? rawBaseURL
    : applyQuery(rawBaseURL, route.query, provider.id, options.variables)

  const apiKey = typeof options.apiKey === 'function' ? options.apiKey() : options.apiKey
  const callerHeaders = typeof options.headers === 'function' ? options.headers() : (options.headers ?? {})
  const headers = buildHeaders(route, provider.id, apiKey, callerHeaders, options.variables)

  const httpOptions: HttpOptions = {
    ...(route.auth === undefined && apiKey !== undefined ? { apiKey } : {}),
    baseURL,
    ...(options.extraBody === undefined ? {} : { extraBody: options.extraBody }),
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    ...(Object.keys(headers).length === 0 ? {} : { headers }),
    model,
    ...(route.path === undefined ? {} : { path: route.path }),
  }

  const finalOptions = options.transform === undefined
    ? httpOptions
    : options.transform(httpOptions, { model, protocol: route.protocol, provider, route, variables: options.variables })

  return { options: finalOptions, protocol: route.protocol, route }
}
