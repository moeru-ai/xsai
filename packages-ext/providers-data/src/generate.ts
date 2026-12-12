import type { ModelType, NormalizeOptions, Protocol, Provider } from '@xsai-ext/providers/core'

import { normalizeCatalog, PROTOCOL_MAP } from '@xsai-ext/providers/core'

export const DEFAULT_PROTOCOLS: readonly Protocol[] = Object.values(PROTOCOL_MAP)

export const DEFAULT_TYPES: readonly ModelType[] = ['chat', 'decision', 'embedding', 'image', 'speech', 'transcription']

export const REQUIRED_PROVIDERS: Readonly<Record<string, readonly Protocol[]>> = {
  anthropic: ['messages'],
  deepseek: ['chat'],
  google: [],
  openai: ['chat', 'responses'],
  openrouter: ['chat'],
}

export const buildCatalogData = (
  rawCatalog: unknown,
  options: NormalizeOptions = {},
): Record<string, Provider> => normalizeCatalog(rawCatalog, {
  description: false,
  protocols: DEFAULT_PROTOCOLS,
  types: DEFAULT_TYPES,
  ...options,
})

const verifyRequiredProvider = (
  providers: Record<string, Provider>,
  id: string,
  requiredProtocols: readonly Protocol[],
  issues: string[],
): void => {
  const provider = providers[id]
  if (provider == null) {
    issues.push(`missing required provider "${id}"`)
    return
  }
  if (Object.keys(provider.models).length === 0)
    issues.push(`provider "${id}" has no models`)
  for (const protocol of requiredProtocols) {
    if (provider.defaults?.[protocol]?.baseURL == null)
      issues.push(`provider "${id}" is missing default "${protocol}" route`)
  }
}

export const verifyCatalogData = (providers: Record<string, Provider>): void => {
  const issues: string[] = []
  for (const [id, requiredProtocols] of Object.entries(REQUIRED_PROVIDERS))
    verifyRequiredProvider(providers, id, requiredProtocols, issues)

  for (const id of ['opencode', 'opencode-go']) {
    const provider = providers[id]
    if (provider == null)
      continue
    const routes = Object.values(provider.models).flatMap(model => Object.values(model.routes))
    if (routes.some(route => route != null && route.headers?.['x-opencode-session'] == null))
      issues.push(`provider "${id}" is missing x-opencode-session header patch`)
  }

  if (issues.length > 0)
    throw new Error(`Catalog verification failed:\n- ${issues.join('\n- ')}`)
}

const literalUnion = (ids: readonly string[]): string =>
  ids.length === 0 ? 'never' : ids.map(id => JSON.stringify(id)).join(' | ')

export const renderProviderModule = (provider: Provider): string =>
  `export default ${JSON.stringify(provider)}\n`

export const renderProviderTypes = (provider: Provider): string => {
  const modelIds = Object.keys(provider.models)
  return [
    'import type { Provider } from \'@xsai-ext/providers/core\'',
    '',
    `declare const provider: Provider<${literalUnion(modelIds)}>`,
    'export default provider',
    '',
  ].join('\n')
}

export const renderFullModule = (providerIds: readonly string[]): string => {
  const imports = providerIds.map((id, index) => `import p${index} from './providers/${id}.js'`)
  const entries = providerIds.map((id, index) => `  ${JSON.stringify(id)}: p${index},`)
  return [
    ...imports,
    '',
    'export default {',
    ...entries,
    '}',
    '',
  ].join('\n')
}

export const renderFullTypes = (providers: Record<string, Provider>): string => {
  const ids = Object.keys(providers)
  return [
    'import type { Provider } from \'@xsai-ext/providers/core\'',
    '',
    `export type ProviderId = ${literalUnion(ids)}`,
    'declare const providers: Record<ProviderId, Provider>',
    'export default providers',
    '',
  ].join('\n')
}

export const renderIndexModule = (providerIds: readonly string[]): string => [
  'export { default as providers } from \'./full.js\'',
  `export const providerIds = ${JSON.stringify(providerIds)}`,
  '',
].join('\n')

export const renderIndexTypes = (): string => [
  'import type { Provider } from \'@xsai-ext/providers/core\'',
  'import type { ProviderId } from \'./full.js\'',
  '',
  'export type { ProviderId }',
  'export declare const providerIds: readonly ProviderId[]',
  'export declare const providers: Record<ProviderId, Provider>',
  '',
].join('\n')
