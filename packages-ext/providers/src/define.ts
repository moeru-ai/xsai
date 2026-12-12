import type { Model, Protocol, Provider, RouteAuth, RouteDefaults } from './types'

import { extractVariables } from './patches'

export interface DefineMultiRouteProviderOptions<TModel extends string = string> {
  doc?: string
  env?: readonly string[]
  id?: string
  models?: Record<TModel, Model>
  name?: string
  routes: Partial<Record<Protocol, RouteInput>>
}

export type DefineProviderOptions<TModel extends string = string>
  = | DefineMultiRouteProviderOptions<TModel>
    | DefineSingleRouteProviderOptions<TModel>

export interface DefineSingleRouteProviderOptions<TModel extends string = string> {
  auth?: RouteAuth
  baseURL: string
  doc?: string
  env?: readonly string[]
  headers?: Record<string, string>
  id?: string
  models?: Record<TModel, Model>
  name?: string
  path?: string
  protocol?: Protocol
  query?: Record<string, string>
}

export type RouteInput = RouteDefaults | string

const toRouteDefaults = (input: RouteInput): RouteDefaults => {
  const route: RouteDefaults = typeof input === 'string'
    ? { baseURL: input }
    : {
        ...input,
        ...(input.path === undefined ? {} : { path: input.path.replace(/^\/+/, '') }),
      }
  const variables = extractVariables([
    route.baseURL,
    ...Object.values(route.headers ?? {}),
    ...Object.values(route.query ?? {}),
  ])
  return variables === undefined ? route : { ...route, variables }
}

const buildDefaults = <TModel extends string>(
  options: DefineProviderOptions<TModel>,
): Partial<Record<Protocol, RouteDefaults>> => {
  if ('routes' in options) {
    const defaults: Partial<Record<Protocol, RouteDefaults>> = {}
    for (const [protocol, route] of Object.entries(options.routes)) {
      if (route !== undefined)
        defaults[protocol] = toRouteDefaults(route)
    }
    return defaults
  }

  const single: RouteDefaults = { baseURL: options.baseURL }
  if (options.auth !== undefined)
    single.auth = options.auth
  if (options.headers !== undefined)
    single.headers = options.headers
  if (options.path !== undefined)
    single.path = options.path
  if (options.query !== undefined)
    single.query = options.query

  return { [options.protocol ?? 'chat']: toRouteDefaults(single) }
}

/**
 * Defines a custom or ad-hoc `Provider` (such as a local Ollama/vLLM server or custom gateway)
 * that works with `resolveRoute()`, `createProvider()`, and `createProviders()`.
 */
export const defineProvider = <TModel extends string = string>(
  options: DefineProviderOptions<TModel>,
): Provider<TModel> => {
  const id = options.id ?? 'custom'
  const defaults = buildDefaults(options)

  return {
    ...(Object.keys(defaults).length === 0 ? {} : { defaults }),
    ...(options.doc === undefined ? {} : { doc: options.doc }),
    env: options.env === undefined ? [] : [...options.env],
    id,
    models: (options.models ?? {}) as Record<TModel, Model>,
    name: options.name ?? id,
  }
}
