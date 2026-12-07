/* eslint-disable no-template-curly-in-string */
import type { Model, Provider, Route, RouteAuth } from '@xsai-ext/providers'

import { computeDefaults } from '@xsai-ext/providers'

export interface ApplyDataOptions {
  extra?: readonly Provider[]
  patches?: Partial<Record<string, RoutePatch>>
}

export interface RoutePatch {
  auth?: RouteAuth
  headers?: Record<string, string>
  query?: Record<string, string>
}

const TEMPLATE = /\$\{(\w+)\}/g

/**
 * Declarative route patches for providers whose auth/header/query requirements
 * are not yet expressed in models.dev v2. Upstream fields always take precedence.
 */
export const routePatches: Partial<Record<string, RoutePatch>> = {
  'azure': {
    auth: { header: 'api-key', prefix: '' },
  },
  'opencode': {
    headers: { 'x-opencode-session': '${session}' },
  },
  'opencode-go': {
    headers: { 'x-opencode-session': '${session}' },
  },
}

const collectVariables = (route: Route): string[] | undefined => {
  const vars = new Set(route.variables ?? [])
  for (const value of [route.baseURL, ...Object.values(route.headers ?? {}), ...Object.values(route.query ?? {})]) {
    for (const match of value.matchAll(TEMPLATE))
      vars.add(match[1])
  }
  return vars.size === 0 ? undefined : [...vars]
}

const patchRoute = (route: Route, patch: RoutePatch): Route => {
  const headers = patch.headers === undefined
    ? route.headers
    : { ...patch.headers, ...route.headers }
  const query = patch.query === undefined
    ? route.query
    : { ...patch.query, ...route.query }
  const patched: Route = {
    ...route,
    ...(route.auth === undefined && patch.auth !== undefined ? { auth: patch.auth } : {}),
    ...(headers === undefined ? {} : { headers }),
    ...(query === undefined ? {} : { query }),
  }
  const variables = collectVariables(patched)
  return variables === undefined ? patched : { ...patched, variables }
}

const patchProvider = (provider: Provider, patch: RoutePatch): Provider => {
  const models: Record<string, Model> = {}
  for (const [id, model] of Object.entries(provider.models)) {
    const routes: Model['routes'] = {}
    for (const [protocol, route] of Object.entries(model.routes)) {
      if (route !== undefined)
        routes[protocol] = patchRoute(route, patch)
    }
    models[id] = { ...model, routes }
  }
  return {
    ...provider,
    defaults: computeDefaults(models),
    models,
  }
}

/** Applies declarative route patches and appends extra providers, sorted by provider ID. */
export const applyProviderData = (
  providers: Record<string, Provider>,
  options: ApplyDataOptions = {},
): Record<string, Provider> => {
  const patches = options.patches ?? routePatches
  const result: Record<string, Provider> = {}

  for (const [id, provider] of Object.entries(providers)) {
    const patch = patches[id]
    result[id] = patch === undefined ? provider : patchProvider(provider, patch)
  }

  for (const extra of options.extra ?? []) {
    if (!Object.hasOwn(result, extra.id))
      result[extra.id] = extra
  }

  return Object.fromEntries(Object.entries(result).toSorted(([a], [b]) => a.localeCompare(b)))
}
