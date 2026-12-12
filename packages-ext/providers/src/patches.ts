/* eslint-disable no-template-curly-in-string */
import type { Route, RoutePatch } from './types'

const TEMPLATE = /\$\{(\w+)\}/g

/**
 * Declarative route patches for providers whose auth, header, or query requirements
 * are not yet expressed in models.dev v2. Upstream fields always take precedence.
 */
export const DEFAULT_PATCHES: Readonly<Partial<Record<string, RoutePatch>>> = {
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

export const extractVariables = (values: readonly (string | undefined)[]): string[] | undefined => {
  const vars = new Set<string>()
  for (const value of values) {
    if (value === undefined)
      continue
    for (const match of value.matchAll(TEMPLATE))
      vars.add(match[1])
  }
  return vars.size === 0 ? undefined : [...vars]
}

export const patchRoute = (route: Route, patch: RoutePatch): Route => {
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
  const variables = extractVariables([
    patched.baseURL,
    ...Object.values(patched.headers ?? {}),
    ...Object.values(patched.query ?? {}),
  ])
  return variables === undefined ? patched : { ...patched, variables }
}
