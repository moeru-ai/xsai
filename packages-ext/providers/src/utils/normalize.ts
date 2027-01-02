/* eslint-disable no-template-curly-in-string */
import type {
  KnownProtocol,
  Model,
  ModelType,
  Protocol,
  Provider,
  Route,
  RouteDefaults,
  RoutePatch,
} from '../types'

import { extractVariables, mergeHeaders } from './route'

export interface NormalizeOptions {
  description?: boolean
  patches?: boolean | Partial<Record<string, RoutePatch>>
  protocols?: readonly Protocol[]
  types?: readonly ModelType[]
}

const EXCLUDE_AUDIO_PROTOCOLS: readonly Protocol[] = ['speech', 'transcriptions']
const EXCLUDE_MEDIA_PROTOCOLS: readonly Protocol[] = ['generations', 'speech', 'transcriptions']

export const DEFAULT_PATCHES: Readonly<Partial<Record<string, RoutePatch>>> = {
  'alibaba': { excludeProtocols: EXCLUDE_MEDIA_PROTOCOLS },
  'alibaba-cn': { excludeProtocols: ['generations'] },
  'alibaba-token-plan': { excludeProtocols: EXCLUDE_MEDIA_PROTOCOLS },
  'alibaba-token-plan-cn': { excludeProtocols: EXCLUDE_MEDIA_PROTOCOLS },
  'azure': { auth: { header: 'api-key', prefix: '' } },
  'cohere': { excludeProtocols: ['transcriptions'] },
  'databricks': { excludeProtocols: ['generations'] },
  'elevenlabs': { excludeProtocols: EXCLUDE_AUDIO_PROTOCOLS },
  'google': { excludeProtocols: EXCLUDE_MEDIA_PROTOCOLS },
  'google-vertex': { excludeProtocols: EXCLUDE_MEDIA_PROTOCOLS },
  'klingai': { excludeProtocols: ['generations'] },
  'minimax': { excludeProtocols: EXCLUDE_MEDIA_PROTOCOLS },
  'minimax-cn': { excludeProtocols: EXCLUDE_MEDIA_PROTOCOLS },
  'minimax-cn-coding-plan': { excludeProtocols: ['generations', 'speech'] },
  'minimax-coding-plan': { excludeProtocols: ['generations', 'speech'] },
  'nvidia': { excludeProtocols: ['generations'] },
  'opencode': { headers: { 'x-opencode-session': '${OPENCODE_SESSION:-xsai}' } },
  'opencode-go': { headers: { 'x-opencode-session': '${OPENCODE_SESSION:-xsai}' } },
  'stepfun': { excludeProtocols: ['transcriptions'] },
  'stepfun-ai': { excludeProtocols: ['transcriptions'] },
  'stepfun-ai-step-plan': { excludeProtocols: ['transcriptions'] },
  'stepfun-step-plan': { excludeProtocols: ['transcriptions'] },
}

export const PROTOCOL_MAP: Record<string, KnownProtocol> = {
  'chat-completions': 'chat',
  'decisions': 'decisions',
  'embeddings': 'embeddings',
  'generate-content': 'generateContent',
  'images': 'generations',
  'messages': 'messages',
  'responses': 'responses',
  'speech': 'speech',
  'systemone': 'systemone',
  'transcriptions': 'transcriptions',
}

type RawModel = Omit<Model, 'routes'> & { api: Record<string, RawRoute> }
type RawProvider = Omit<Provider, 'defaults' | 'env' | 'models'> & { env?: string[], models: Record<string, RawModel> }
type RawRoute = Omit<Route, 'baseURL' | 'protocol' | 'variables'> & { base_url: string }

export const normalizeProtocol = (key: string): Protocol =>
  PROTOCOL_MAP[key] ?? key.replace(/[-_]([a-z0-9])/gi, (_, char: string) => char.toUpperCase())

const normalizeRoute = (protocol: Protocol, raw: RawRoute, patch?: RoutePatch): Route => {
  const headers = patch?.headers == null ? raw.headers : mergeHeaders(patch.headers, raw.headers)
  const query = patch?.query == null ? raw.query : { ...patch.query, ...raw.query }
  const auth = raw.auth ?? (patch?.auth == null ? undefined : { ...patch.auth })

  return {
    auth,
    baseURL: raw.base_url,
    capabilities: raw.capabilities,
    compatibility: raw.compatibility,
    headers,
    path: raw.path,
    protocol,
    query,
    variables: extractVariables([raw.base_url, ...Object.values(headers ?? {}), ...Object.values(query ?? {})]),
  }
}

const normalizeModel = (
  raw: RawModel,
  options: NormalizeOptions,
  allowedProtocols?: Set<Protocol>,
  allowedTypes?: Set<ModelType>,
  patch?: RoutePatch,
): Model | undefined => {
  if (allowedTypes != null && !allowedTypes.has(raw.type))
    return undefined

  const excludedProtocols = patch?.excludeProtocols == null ? undefined : new Set(patch.excludeProtocols)
  const routes: Partial<Record<Protocol, Route>> = {}
  for (const [key, value] of Object.entries(raw.api)) {
    const protocol = normalizeProtocol(key)
    if (excludedProtocols?.has(protocol) === true)
      continue
    if (allowedProtocols == null || allowedProtocols.has(protocol))
      routes[protocol] = normalizeRoute(protocol, value, patch)
  }

  if ((allowedProtocols != null || excludedProtocols != null) && Object.keys(routes).length === 0)
    return undefined

  return {
    capabilities: raw.capabilities,
    cost: raw.cost,
    description: options.description === false ? undefined : raw.description,
    id: raw.id,
    limit: raw.limit,
    modalities: raw.modalities,
    name: raw.name,
    routes,
    status: raw.status,
    type: raw.type,
  }
}

export const computeDefaults = (models: Record<string, Model>): Provider['defaults'] => {
  const counts = new Map<Protocol, Map<string, { count: number, route: RouteDefaults }>>()
  const nativeCounts = new Map<Protocol, number>()

  for (const model of Object.values(models)) {
    const routes = Object.values(model.routes).filter((r): r is Route => r != null)
    if (routes.length > 0)
      nativeCounts.set(routes[0].protocol, (nativeCounts.get(routes[0].protocol) ?? 0) + 1)

    for (const route of routes) {
      if (route.path != null)
        continue
      const entry: RouteDefaults = {
        auth: route.auth,
        baseURL: route.baseURL,
        headers: route.headers,
        query: route.query,
        variables: route.variables,
      }
      const key = JSON.stringify(entry)
      const byRoute = counts.get(route.protocol) ?? new Map<string, { count: number, route: RouteDefaults }>()
      counts.set(route.protocol, byRoute)
      byRoute.set(key, { count: (byRoute.get(key)?.count ?? 0) + 1, route: entry })
    }
  }

  const ordered = [...counts.keys()].toSorted((a, b) =>
    (nativeCounts.get(b) ?? 0) - (nativeCounts.get(a) ?? 0) || a.localeCompare(b),
  )

  const defaults: NonNullable<Provider['defaults']> = {}
  for (const protocol of ordered) {
    const [best] = [...counts.get(protocol)!.entries()]
      .toSorted(([keyA, a], [keyB, b]) => b.count - a.count || keyA.localeCompare(keyB))
    defaults[protocol] = best[1].route
  }
  return Object.keys(defaults).length === 0 ? undefined : defaults
}

export const normalizeModelsDev = (data: unknown, options: NormalizeOptions = {}): Record<string, Provider> => {
  const allowedProtocols = options.protocols == null ? undefined : new Set(options.protocols)
  const allowedTypes = options.types == null ? undefined : new Set(options.types)
  const patches = options.patches === false
    ? {}
    : options.patches == null || options.patches === true
      ? DEFAULT_PATCHES
      : { ...DEFAULT_PATCHES, ...options.patches }

  const providers: Record<string, Provider> = {}
  for (const [, raw] of Object.entries(data as Record<string, RawProvider>).toSorted(([a], [b]) => a.localeCompare(b))) {
    const patch = patches[raw.id]
    const models: Record<string, Model> = {}
    for (const [, rawModel] of Object.entries(raw.models).toSorted(([a], [b]) => a.localeCompare(b))) {
      const model = normalizeModel(rawModel, options, allowedProtocols, allowedTypes, patch)
      if (model != null)
        models[model.id] = model
    }
    if ((allowedProtocols != null || allowedTypes != null || patch?.excludeProtocols != null) && Object.keys(models).length === 0)
      continue
    providers[raw.id] = {
      defaults: computeDefaults(models),
      doc: raw.doc,
      env: raw.env ?? [],
      id: raw.id,
      models,
      name: raw.name,
    }
  }

  return providers
}
