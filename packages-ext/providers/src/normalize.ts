import type {
  KnownModelType,
  KnownProtocol,
  Model,
  ModelLimit,
  ModelModalities,
  ModelType,
  Protocol,
  Provider,
  Route,
  RouteAuth,
  RouteDefaults,
  RoutePatch,
} from './types'

import { DEFAULT_PATCHES, extractVariables, patchRoute } from './patches'

export interface NormalizeOptions {
  /** Keeps model descriptions. Defaults to `true` (forced `false` when `slim` is `true`). */
  description?: boolean
  /** Applies declarative route patches (`true` = `DEFAULT_PATCHES`, `false` = none, or custom map). Defaults to `true`. */
  patches?: boolean | Partial<Record<string, RoutePatch>>
  /** Keeps only routes for these protocols and drops models/providers with no remaining routes. */
  protocols?: readonly Protocol[]
  /** Drops `description`, `capabilities`, `cost`, and `compatibility` for compact caches. Defaults to `false`. */
  slim?: boolean
  /** Throws on the first invalid entry instead of skipping it. */
  strict?: boolean
  /** Keeps only models with one of these types. */
  types?: readonly ModelType[]
}

/** Maps models.dev v2 wire keys to xsAI protocol names. Unknown keys are converted to camelCase. */
export const PROTOCOL_MAP: Record<string, KnownProtocol> = {
  'chat-completions': 'chat',
  'decisions': 'decisions',
  'embeddings': 'embeddings',
  'images': 'generations',
  'interactions': 'interactions',
  'messages': 'messages',
  'responses': 'responses',
  'speech': 'speech',
  'systemone': 'systemone',
  'transcriptions': 'transcriptions',
}

/** Maps known xsAI protocol names to models.dev v2 model types for `?type=` query filtering. */
export const PROTOCOL_TYPES: Partial<Record<KnownProtocol, KnownModelType>> = {
  chat: 'chat',
  decisions: 'decision',
  embeddings: 'embedding',
  generations: 'image',
  messages: 'chat',
  responses: 'chat',
  speech: 'speech',
  systemone: 'decision',
  transcriptions: 'transcription',
}

const toCamelCase = (key: string): string => {
  const parts = key.split(/[-_]/).filter(part => part.length > 0)
  return parts
    .map((part, index) => (index === 0 ? part : `${part[0].toUpperCase()}${part.slice(1)}`))
    .join('')
}

/** Converts a models.dev v2 wire key to its normalized camelCase xsAI protocol name. */
export const normalizeProtocol = (key: string): Protocol =>
  PROTOCOL_MAP[key] ?? toCamelCase(key)

class InvalidEntryError extends TypeError {}

const fail = (path: string, expected: string): never => {
  throw new InvalidEntryError(`${path}: expected ${expected}`)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asRecord = (value: unknown, path: string) => isRecord(value) ? value : fail(path, 'an object')
const asString = (value: unknown, path: string) => typeof value === 'string' ? value : fail(path, 'a string')
const asNumber = (value: unknown, path: string) => typeof value === 'number' && Number.isFinite(value) ? value : fail(path, 'a number')
const asStrings = (value: unknown, path: string) => Array.isArray(value)
  ? value.map((item, index) => asString(item, `${path}[${index}]`))
  : fail(path, 'an array of strings')

const asStringRecord = (value: unknown, path: string): Record<string, string> =>
  Object.fromEntries(Object.entries(asRecord(value, path)).map(([k, v]) => [k, asString(v, `${path}.${k}`)]))

const optional = <T>(value: unknown, path: string, decode: (value: unknown, path: string) => T): T | undefined =>
  value === undefined ? undefined : decode(value, path)

const attempt = <T>(decode: () => T, options: NormalizeOptions): T | undefined => {
  try {
    return decode()
  }
  catch (error) {
    if (options.strict === true || !(error instanceof InvalidEntryError))
      throw error
    return undefined
  }
}

const decodeAuth = (value: unknown, path: string): RouteAuth => {
  const auth = asRecord(value, path)
  return {
    header: asString(auth.header, `${path}.header`),
    prefix: optional(auth.prefix, `${path}.prefix`, asString),
  }
}

const decodeRoute = (protocol: Protocol, value: unknown, path: string, slim: boolean, patch?: RoutePatch): Route => {
  const route = asRecord(value, path)
  const baseURL = asString(route.base_url, `${path}.base_url`)
  const headers = optional(route.headers, `${path}.headers`, asStringRecord)
  const query = optional(route.query, `${path}.query`, asStringRecord)
  const variables = extractVariables([
    baseURL,
    ...Object.values(headers ?? {}),
    ...Object.values(query ?? {}),
  ])

  const decoded: Route = {
    ...(route.auth === undefined ? {} : { auth: decodeAuth(route.auth, `${path}.auth`) }),
    baseURL,
    ...(!slim && route.capabilities !== undefined ? { capabilities: asRecord(route.capabilities, `${path}.capabilities`) } : {}),
    ...(!slim && route.compatibility !== undefined ? { compatibility: asRecord(route.compatibility, `${path}.compatibility`) } : {}),
    ...(headers === undefined ? {} : { headers }),
    // `HttpOptions.path` follows URL rules, so a leading `/` would drop the base URL path.
    ...(route.path === undefined ? {} : { path: asString(route.path, `${path}.path`).replace(/^\/+/, '') }),
    protocol,
    ...(query === undefined ? {} : { query }),
    ...(variables === undefined ? {} : { variables }),
  }

  return patch === undefined ? decoded : patchRoute(decoded, patch)
}

const decodeLimit = (value: unknown, path: string): ModelLimit => {
  const limit = asRecord(value, path)
  return {
    ...(limit.context === undefined ? {} : { context: asNumber(limit.context, `${path}.context`) }),
    ...(limit.input === undefined ? {} : { input: asNumber(limit.input, `${path}.input`) }),
    ...(limit.output === undefined ? {} : { output: asNumber(limit.output, `${path}.output`) }),
  }
}

const decodeModalities = (value: unknown, path: string): ModelModalities => {
  const modalities = asRecord(value, path)
  return {
    input: asStrings(modalities.input, `${path}.input`),
    output: asStrings(modalities.output, `${path}.output`),
  }
}

const decodeModelRoutes = (
  api: Record<string, unknown>,
  path: string,
  options: NormalizeOptions,
  allowedProtocols?: Set<Protocol>,
  patch?: RoutePatch,
): Partial<Record<Protocol, Route>> => {
  const slim = options.slim === true
  const routes: Partial<Record<Protocol, Route>> = {}
  for (const [key, routeValue] of Object.entries(api)) {
    const protocol = normalizeProtocol(key)
    if (allowedProtocols !== undefined && !allowedProtocols.has(protocol))
      continue
    const decoded = attempt(() => decodeRoute(protocol, routeValue, `${path}.${key}`, slim, patch), options)
    if (decoded !== undefined)
      routes[protocol] = decoded
  }
  return routes
}

const decodeModel = (
  value: unknown,
  path: string,
  options: NormalizeOptions,
  allowedProtocols?: Set<Protocol>,
  allowedTypes?: Set<ModelType>,
  patch?: RoutePatch,
): Model | undefined => {
  const model = asRecord(value, path)
  const type = asString(model.type, `${path}.type`)
  if (allowedTypes !== undefined && !allowedTypes.has(type))
    return undefined

  const routes = decodeModelRoutes(asRecord(model.api, `${path}.api`), `${path}.api`, options, allowedProtocols, patch)
  if (allowedProtocols !== undefined && Object.keys(routes).length === 0)
    return undefined

  const slim = options.slim === true
  const keepDescription = !slim && options.description !== false

  return {
    ...(!slim && model.capabilities !== undefined ? { capabilities: asRecord(model.capabilities, `${path}.capabilities`) } : {}),
    ...(!slim && model.cost !== undefined ? { cost: asRecord(model.cost, `${path}.cost`) } : {}),
    ...(keepDescription && model.description !== undefined ? { description: asString(model.description, `${path}.description`) } : {}),
    id: asString(model.id, `${path}.id`),
    ...(model.limit === undefined ? {} : { limit: decodeLimit(model.limit, `${path}.limit`) }),
    ...(model.modalities === undefined ? {} : { modalities: decodeModalities(model.modalities, `${path}.modalities`) }),
    name: asString(model.name, `${path}.name`),
    routes,
    ...(model.status === undefined ? {} : { status: asString(model.status, `${path}.status`) }),
    type,
  }
}

const toDefaultEntry = (route: Route): RouteDefaults => ({
  ...(route.auth === undefined ? {} : { auth: route.auth }),
  baseURL: route.baseURL,
  ...(route.headers === undefined ? {} : { headers: route.headers }),
  ...(route.query === undefined ? {} : { query: route.query }),
  ...(route.variables === undefined ? {} : { variables: route.variables }),
})

const tallyDefaultRoute = (
  counts: Map<Protocol, Map<string, { count: number, route: RouteDefaults }>>,
  route: Route,
): void => {
  if (route.path !== undefined)
    return
  const entry = toDefaultEntry(route)
  const key = JSON.stringify(entry)
  let byRoute = counts.get(route.protocol)
  if (byRoute === undefined) {
    byRoute = new Map()
    counts.set(route.protocol, byRoute)
  }
  const existing = byRoute.get(key)
  if (existing === undefined)
    byRoute.set(key, { count: 1, route: entry })
  else
    existing.count += 1
}

/**
 * Computes each protocol's most common default route (excluding routes with custom paths),
 * ordered by how often each protocol appears first (native) on models, then alphabetically.
 */
export const computeDefaults = (models: Record<string, Model>): Provider['defaults'] => {
  const counts = new Map<Protocol, Map<string, { count: number, route: RouteDefaults }>>()
  const nativeCounts = new Map<Protocol, number>()

  for (const model of Object.values(models)) {
    const routes = Object.values(model.routes).filter((route): route is Route => route !== undefined)
    if (routes.length > 0)
      nativeCounts.set(routes[0].protocol, (nativeCounts.get(routes[0].protocol) ?? 0) + 1)
    for (const route of routes)
      tallyDefaultRoute(counts, route)
  }

  const orderedProtocols = [...counts.keys()].toSorted((a, b) =>
    (nativeCounts.get(b) ?? 0) - (nativeCounts.get(a) ?? 0) || a.localeCompare(b),
  )

  const defaults: NonNullable<Provider['defaults']> = {}
  for (const protocol of orderedProtocols) {
    const [best] = [...counts.get(protocol)!.entries()]
      .toSorted(([keyA, a], [keyB, b]) => b.count - a.count || keyA.localeCompare(keyB))
    defaults[protocol] = best[1].route
  }
  return Object.keys(defaults).length === 0 ? undefined : defaults
}

const resolvePatches = (patches: NormalizeOptions['patches']): Partial<Record<string, RoutePatch>> => {
  if (patches === false)
    return {}
  if (patches === undefined || patches === true)
    return DEFAULT_PATCHES
  return { ...DEFAULT_PATCHES, ...patches }
}

const decodeProvider = (
  value: unknown,
  path: string,
  options: NormalizeOptions,
  patches: Partial<Record<string, RoutePatch>>,
  allowedProtocols?: Set<Protocol>,
  allowedTypes?: Set<ModelType>,
): Provider | undefined => {
  const provider = asRecord(value, path)
  const id = asString(provider.id, `${path}.id`)
  const patch = patches[id]
  const models: Record<string, Model> = {}
  const entries = Object.entries(asRecord(provider.models, `${path}.models`))
    .toSorted(([a], [b]) => a.localeCompare(b))

  for (const [key, model] of entries) {
    const decoded = attempt(() => decodeModel(model, `${path}.models.${key}`, options, allowedProtocols, allowedTypes, patch), options)
    if (decoded !== undefined)
      models[decoded.id] = decoded
  }

  if ((allowedProtocols !== undefined || allowedTypes !== undefined) && Object.keys(models).length === 0)
    return undefined

  const defaults = computeDefaults(models)
  return {
    ...(defaults === undefined ? {} : { defaults }),
    ...(provider.doc === undefined ? {} : { doc: asString(provider.doc, `${path}.doc`) }),
    env: provider.env === undefined ? [] : asStrings(provider.env, `${path}.env`),
    id,
    models,
    name: asString(provider.name, `${path}.name`),
  }
}

/** Normalizes a models.dev v2 catalog, sorted by provider and model ID. */
export const normalizeCatalog = (catalog: unknown, options: NormalizeOptions = {}): Record<string, Provider> => {
  const allowedProtocols = options.protocols === undefined ? undefined : new Set(options.protocols)
  const allowedTypes = options.types === undefined ? undefined : new Set(options.types)
  const patches = resolvePatches(options.patches)
  const providers: Record<string, Provider> = {}
  let validProviders = 0

  for (const [key, provider] of Object.entries(asRecord(catalog, 'catalog')).toSorted(([a], [b]) => a.localeCompare(b))) {
    const decoded = attempt(() => {
      const result = decodeProvider(provider, key, options, patches, allowedProtocols, allowedTypes)
      validProviders += 1
      return result
    }, options)
    if (decoded !== undefined)
      providers[decoded.id] = decoded
  }

  if (validProviders === 0)
    throw new TypeError('catalog: no valid provider')
  return providers
}
