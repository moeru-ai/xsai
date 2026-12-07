import type { KnownProtocol, Model, ModelLimit, ModelModalities, ModelType, Protocol, Provider, Route, RouteAuth } from './types'

export interface NormalizeOptions {
  /** Keeps model descriptions. Defaults to `true`. */
  description?: boolean
  /** Keeps only routes for these protocols and drops models with no remaining routes. */
  protocols?: readonly Protocol[]
  /** Throws on the first invalid entry instead of skipping it. */
  strict?: boolean
  /** Keeps only models with one of these types. */
  types?: readonly ModelType[]
}

/** Maps models.dev v2 wire keys to xsAI protocol names. */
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

const TEMPLATE = /\$\{(\w+)\}/g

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

const extractVariables = (values: (string | undefined)[]): string[] | undefined => {
  const vars = new Set<string>()
  for (const value of values) {
    if (value === undefined)
      continue
    for (const match of value.matchAll(TEMPLATE))
      vars.add(match[1])
  }
  return vars.size === 0 ? undefined : [...vars]
}

const decodeAuth = (value: unknown, path: string): RouteAuth => {
  const auth = asRecord(value, path)
  return {
    header: asString(auth.header, `${path}.header`),
    prefix: optional(auth.prefix, `${path}.prefix`, asString),
  }
}

const decodeRoute = (protocol: Protocol, value: unknown, path: string): Route => {
  const route = asRecord(value, path)
  const baseURL = asString(route.base_url, `${path}.base_url`)
  const headers = optional(route.headers, `${path}.headers`, asStringRecord)
  const query = optional(route.query, `${path}.query`, asStringRecord)
  const variables = extractVariables([
    baseURL,
    ...Object.values(headers ?? {}),
    ...Object.values(query ?? {}),
  ])

  return {
    auth: optional(route.auth, `${path}.auth`, decodeAuth),
    baseURL,
    capabilities: optional(route.capabilities, `${path}.capabilities`, asRecord),
    compatibility: optional(route.compatibility, `${path}.compatibility`, asRecord),
    headers,
    // `HttpOptions.path` follows URL rules, so a leading `/` would drop the base URL path.
    path: optional(route.path, `${path}.path`, asString)?.replace(/^\/+/, ''),
    protocol,
    query,
    variables,
  }
}

const decodeLimit = (value: unknown, path: string): ModelLimit => {
  const limit = asRecord(value, path)
  return {
    context: optional(limit.context, `${path}.context`, asNumber),
    input: optional(limit.input, `${path}.input`, asNumber),
    output: optional(limit.output, `${path}.output`, asNumber),
  }
}

const decodeModalities = (value: unknown, path: string): ModelModalities => {
  const modalities = asRecord(value, path)
  return {
    input: asStrings(modalities.input, `${path}.input`),
    output: asStrings(modalities.output, `${path}.output`),
  }
}

const decodeModel = (
  value: unknown,
  path: string,
  options: NormalizeOptions,
  allowedProtocols?: Set<Protocol>,
  allowedTypes?: Set<ModelType>,
): Model | undefined => {
  const model = asRecord(value, path)
  const type = asString(model.type, `${path}.type`)
  if (allowedTypes !== undefined && !allowedTypes.has(type))
    return undefined

  const routes: Partial<Record<Protocol, Route>> = {}
  for (const [key, routeValue] of Object.entries(asRecord(model.api, `${path}.api`))) {
    const protocol: Protocol = PROTOCOL_MAP[key] ?? key
    if (allowedProtocols !== undefined && !allowedProtocols.has(protocol))
      continue
    const decoded = attempt(() => decodeRoute(protocol, routeValue, `${path}.api.${key}`), options)
    if (decoded !== undefined)
      routes[protocol] = decoded
  }

  if (allowedProtocols !== undefined && Object.keys(routes).length === 0)
    return undefined

  return {
    capabilities: optional(model.capabilities, `${path}.capabilities`, asRecord),
    cost: optional(model.cost, `${path}.cost`, asRecord),
    description: options.description === false ? undefined : optional(model.description, `${path}.description`, asString),
    id: asString(model.id, `${path}.id`),
    limit: optional(model.limit, `${path}.limit`, decodeLimit),
    modalities: optional(model.modalities, `${path}.modalities`, decodeModalities),
    name: asString(model.name, `${path}.name`),
    routes,
    status: optional(model.status, `${path}.status`, asString),
    type,
  }
}

const toDefaultEntry = (route: Route): Omit<Route, 'protocol'> => ({
  ...(route.auth === undefined ? {} : { auth: route.auth }),
  baseURL: route.baseURL,
  ...(route.headers === undefined ? {} : { headers: route.headers }),
  ...(route.query === undefined ? {} : { query: route.query }),
  ...(route.variables === undefined ? {} : { variables: route.variables }),
})

const mergeDefaultCandidate = (
  candidates: Map<Protocol, null | { key: string, route: Omit<Route, 'protocol'> }>,
  route: Route,
) => {
  if (route.path !== undefined) {
    candidates.set(route.protocol, null)
    return
  }
  const entry = toDefaultEntry(route)
  const key = JSON.stringify(entry)
  const existing = candidates.get(route.protocol)
  if (existing === undefined)
    candidates.set(route.protocol, { key, route: entry })
  else if (existing !== null && existing.key !== key)
    candidates.set(route.protocol, null)
}

/**
 * Gives a protocol a default route when every model route for it shares the same base URL,
 * auth, headers, and query, and has no custom path.
 */
export const computeDefaults = (models: Record<string, Model>): Provider['defaults'] => {
  const candidates = new Map<Protocol, null | { key: string, route: Omit<Route, 'protocol'> }>()

  for (const model of Object.values(models)) {
    for (const route of Object.values(model.routes)) {
      if (route !== undefined)
        mergeDefaultCandidate(candidates, route)
    }
  }

  const defaults: NonNullable<Provider['defaults']> = {}
  for (const [protocol, entry] of [...candidates].toSorted(([a], [b]) => a.localeCompare(b))) {
    if (entry !== null)
      defaults[protocol] = entry.route
  }
  return Object.keys(defaults).length === 0 ? undefined : defaults
}

const decodeProvider = (
  value: unknown,
  path: string,
  options: NormalizeOptions,
  allowedProtocols?: Set<Protocol>,
  allowedTypes?: Set<ModelType>,
): Provider | undefined => {
  const provider = asRecord(value, path)
  const models: Record<string, Model> = {}
  const entries = Object.entries(asRecord(provider.models, `${path}.models`))
    .toSorted(([a], [b]) => a.localeCompare(b))

  for (const [key, model] of entries) {
    const decoded = attempt(() => decodeModel(model, `${path}.models.${key}`, options, allowedProtocols, allowedTypes), options)
    if (decoded !== undefined)
      models[decoded.id] = decoded
  }

  if ((allowedProtocols !== undefined || allowedTypes !== undefined) && Object.keys(models).length === 0)
    return undefined

  return {
    defaults: computeDefaults(models),
    doc: optional(provider.doc, `${path}.doc`, asString),
    env: provider.env === undefined ? [] : asStrings(provider.env, `${path}.env`),
    id: asString(provider.id, `${path}.id`),
    models,
    name: asString(provider.name, `${path}.name`),
  }
}

/** Normalizes a models.dev v2 catalog, sorted by provider and model ID. */
export const normalizeCatalog = (catalog: unknown, options: NormalizeOptions = {}): Record<string, Provider> => {
  const allowedProtocols = options.protocols === undefined ? undefined : new Set(options.protocols)
  const allowedTypes = options.types === undefined ? undefined : new Set(options.types)
  const providers: Record<string, Provider> = {}
  let validProviders = 0

  for (const [key, provider] of Object.entries(asRecord(catalog, 'catalog')).toSorted(([a], [b]) => a.localeCompare(b))) {
    const decoded = attempt(() => {
      const result = decodeProvider(provider, key, options, allowedProtocols, allowedTypes)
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
