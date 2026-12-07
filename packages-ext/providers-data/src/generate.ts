import type { ModelType, NormalizeOptions, Protocol, Provider } from '@xsai-ext/providers'

import { normalizeCatalog, PROTOCOL_MAP } from '@xsai-ext/providers'

import { extraProviders } from './extra'
import { applyProviderData, routePatches } from './patches'

export const DEFAULT_PROTOCOLS: readonly Protocol[] = Object.values(PROTOCOL_MAP)

export const DEFAULT_TYPES: readonly ModelType[] = ['chat', 'decision', 'embedding', 'image', 'speech', 'transcription']

export const buildCatalogData = (
  rawCatalog: unknown,
  options: NormalizeOptions = {},
): Record<string, Provider> => {
  const normalized = normalizeCatalog(rawCatalog, {
    description: false,
    protocols: DEFAULT_PROTOCOLS,
    types: DEFAULT_TYPES,
    ...options,
  })
  return applyProviderData(normalized, {
    extra: extraProviders,
    patches: routePatches,
  })
}

const literalUnion = (ids: readonly string[]): string =>
  ids.length === 0 ? 'never' : ids.map(id => JSON.stringify(id)).join(' | ')

export const renderProviderModule = (provider: Provider): string =>
  `export default ${JSON.stringify(provider)}\n`

export const renderProviderTypes = (provider: Provider): string => {
  const modelIds = Object.keys(provider.models)
  return [
    'import type { Provider } from \'@xsai-ext/providers\'',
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
    'import type { Provider } from \'@xsai-ext/providers\'',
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
  'import type { Provider } from \'@xsai-ext/providers\'',
  'import type { ProviderId } from \'./full.js\'',
  '',
  'export type { ProviderId }',
  'export declare const providerIds: readonly ProviderId[]',
  'export declare const providers: Record<ProviderId, Provider>',
  '',
].join('\n')
