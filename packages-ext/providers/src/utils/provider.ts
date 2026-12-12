import type {
  BaseURLInput,
  HeadersInput,
  Modality,
  ModelCallOptions,
  ProtocolAdapters,
  ProtocolGroup,
  Provider,
  ProviderClient,
  ProviderInput,
  ProviderModelId,
  ProviderModels,
  ProviderOptions,
  ProvidersClient,
  ProvidersData,
  ProvidersOptions,
  ResolveRouteOptions,
} from '../types'

import { XSAIError } from '@xsai/shared'

import { resolveRoute } from './route'

export type ProtocolLoader = () => Promise<ProtocolAdapters>

const MODALITIES: readonly Modality[] = ['decision', 'embed', 'image', 'speech', 'text', 'transcription']

const normalizeInput = <TModels extends ProviderModels>(
  input: ProviderInput<TModels>,
  fallbackId = 'custom',
): { baseURL?: BaseURLInput, provider: Provider<TModels> } => {
  if (!('baseURL' in input))
    return { provider: input }
  const id = input.id ?? fallbackId
  return {
    baseURL: input.baseURL,
    provider: {
      env: [],
      id,
      models: {},
      name: input.name ?? id,
    },
  }
}

const mergeBaseURL = (base?: BaseURLInput, override?: BaseURLInput): BaseURLInput | undefined =>
  override == null
    ? base
    : base != null && typeof base === 'object' && !(base instanceof URL) && typeof override === 'object' && !(override instanceof URL)
      ? { ...base, ...override }
      : override

const resolveHeaders = (base?: HeadersInput, override?: HeadersInput): Record<string, string | undefined> | undefined =>
  base == null && override == null
    ? undefined
    : { ...(typeof base === 'function' ? base() : base), ...(typeof override === 'function' ? override() : override) }

const lazyOnce = <T>(load: () => Promise<T>): () => Promise<T> => {
  let pending: Promise<T> | undefined
  return async () => {
    pending ??= load().catch((error: unknown) => {
      pending = undefined
      throw error
    })
    return pending
  }
}

const invokeProtocol = (
  provider: Provider,
  modality: Modality,
  group: ProtocolGroup,
  model: string,
  routeOptions: Omit<ResolveRouteOptions, 'protocols'>,
  protocol?: string,
): unknown => {
  const protocols = protocol == null ? Object.keys(group).filter(k => group[k] != null) : [protocol]
  if (protocols.length === 0)
    throw new XSAIError('unsupported-protocol', `No ${modality} protocol adapters registered for provider ${provider.id}`)
  const resolved = resolveRoute(provider, model, { ...routeOptions, protocols })
  const adapter = group[resolved.protocol]
  if (adapter == null)
    throw new XSAIError('unsupported-protocol', `No ${modality} protocol adapter registered for protocol ${resolved.protocol}`)
  return adapter(resolved.options)
}

export const createProvider = <
  TModels extends ProviderModels = ProviderModels,
  TProtocols extends ProtocolAdapters = ProtocolAdapters,
>(
  input: ProviderInput<TModels>,
  options: ProviderOptions<TProtocols> = {},
  loadProtocols?: ProtocolLoader,
): ProviderClient<TModels, TProtocols> => {
  const { baseURL: endpointBaseURL, provider } = normalizeInput(input)
  const providerBaseURL = mergeBaseURL(endpointBaseURL, options.baseURL)
  const opencodeSession = `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`

  const toRouteOptions = (call: ModelCallOptions = {}) => ({
    apiKey: call.apiKey ?? options.apiKey,
    baseURL: mergeBaseURL(providerBaseURL, call.baseURL),
    extraBody: options.extraBody == null && call.extraBody == null ? undefined : { ...options.extraBody, ...call.extraBody },
    fetch: call.fetch ?? options.fetch,
    headers: resolveHeaders(options.headers, call.headers),
    variables: { OPENCODE_SESSION: opencodeSession, ...options.variables, ...call.variables },
  })

  const makeModality = (modality: Modality) =>
    (model: ProviderModelId<TModels> | (string & {}), call: ModelCallOptions = {}) => {
      const explicit = options.protocols?.[modality]
      const routeOptions = toRouteOptions(call)
      if (loadProtocols == null)
        return invokeProtocol(provider, modality, explicit ?? {}, model, routeOptions, call.protocol)

      const getModel = lazyOnce(async () => {
        const discovered = await loadProtocols()
        return invokeProtocol(provider, modality, { ...discovered[modality], ...explicit }, model, routeOptions, call.protocol) as (opts: unknown) => Promise<unknown>
      })
      return async (modelOptions: unknown) => (await getModel())(modelOptions)
    }

  const models = (call: Omit<ModelCallOptions, 'extraBody' | 'protocol'> = {}) => {
    const extraDefaults = Object.keys(provider.defaults ?? {}).filter(k => k !== 'models' && k !== 'chat' && k !== 'responses')
    const protocols = ['models', 'chat', 'responses', ...extraDefaults]
    const routeOptions = toRouteOptions(call)
    if (routeOptions.baseURL == null && Object.keys(provider.defaults ?? {}).length === 0)
      throw new XSAIError('unsupported-protocol', `No models route for provider ${provider.id}`)
    const { extraBody: _e, model: _m, path: _p, ...httpOptions } = resolveRoute(provider, '', { ...routeOptions, protocols }).options
    if (options.protocols?.models != null)
      return options.protocols.models(httpOptions)
    if (loadProtocols == null)
      throw new XSAIError('unsupported-protocol', `No models protocol adapter registered for provider ${provider.id}`)

    const getCatalog = lazyOnce(async () => {
      const discovered = await loadProtocols()
      if (discovered.models == null)
        throw new XSAIError('unsupported-protocol', `No models protocol adapter registered for provider ${provider.id}`)
      return discovered.models(httpOptions) as { list: (opts?: unknown) => Promise<unknown>, retrieve: (opts: unknown) => Promise<unknown> }
    })
    return {
      list: async (opts?: unknown) => (await getCatalog()).list(opts),
      retrieve: async (opts: unknown) => (await getCatalog()).retrieve(opts),
    }
  }

  const client: Record<string, unknown> = {
    data: provider,
    models,
    resolve: (model: ProviderModelId<TModels> | (string & {}), call: ResolveRouteOptions) =>
      resolveRoute(provider, model, { ...toRouteOptions(call), protocols: call.protocols }),
  }
  for (const modality of MODALITIES)
    client[modality] = makeModality(modality)
  return client as ProviderClient<TModels, TProtocols>
}

const splitSpec = (spec: string): readonly [string, string] => {
  const slash = spec.indexOf('/')
  if (slash <= 0 || slash === spec.length - 1)
    throw new XSAIError('invalid-input', `Expected "provider/model" identifier, received "${spec}"`)
  return [spec.slice(0, slash), spec.slice(slash + 1)]
}

export const createProviders = <
  TData extends ProvidersData = ProvidersData,
  TProtocols extends ProtocolAdapters = ProtocolAdapters,
>(
  data: TData,
  options: ProvidersOptions<TProtocols> = {},
  loadProtocols?: ProtocolLoader,
): ProvidersClient<TData, TProtocols> => {
  const cache = new Map<string, ProviderClient<ProviderModels, TProtocols>>()

  const getClient = (providerId: string): ProviderClient<ProviderModels, TProtocols> => {
    const existing = cache.get(providerId)
    if (existing != null)
      return existing

    const entry = Object.hasOwn(data, providerId) ? data[providerId] : undefined
    if (entry == null)
      throw new XSAIError('invalid-input', `Unknown provider "${providerId}"`)

    const { provider } = normalizeInput(entry, providerId)
    const { apiKey: apiKeyOpt, baseURL: baseURLOpt, headers: headersOpt } = options
    const headers: HeadersInput | undefined = typeof headersOpt === 'function'
      ? () => headersOpt(provider) ?? {}
      : headersOpt

    const client = createProvider(
      'baseURL' in entry ? { id: providerId, ...entry } : entry,
      {
        apiKey: typeof apiKeyOpt === 'function' ? () => apiKeyOpt(provider) : apiKeyOpt,
        baseURL: typeof baseURLOpt === 'function' ? baseURLOpt(provider) : baseURLOpt,
        extraBody: options.extraBody,
        fetch: options.fetch,
        headers,
        protocols: options.protocols,
        variables: options.variables,
      },
      loadProtocols,
    )
    cache.set(providerId, client)
    return client
  }

  const delegate = <K extends Modality>(modality: K) =>
    (spec: string, call?: ModelCallOptions<never>) => {
      const [providerId, modelId] = splitSpec(spec)
      return getClient(providerId)[modality](modelId, call)
    }

  const client: Record<string, unknown> = {
    data,
    models: (providerId: (keyof TData & string) | (string & {}), call?: Omit<ModelCallOptions, 'extraBody' | 'protocol'>) =>
      getClient(providerId).models(call),
    provider: getClient,
    resolve: (spec: string, call: ResolveRouteOptions) => {
      const [providerId, modelId] = splitSpec(spec)
      return getClient(providerId).resolve(modelId, call)
    },
  }
  for (const modality of MODALITIES)
    client[modality] = delegate(modality)
  return client as ProvidersClient<TData, TProtocols>
}
