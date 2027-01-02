import type { Adapter, Modality, ModelCatalogAdapter, ProtocolAdapters, ProtocolGroup } from '../types'

export type ModuleImporter = (specifier: string) => Promise<Record<string, unknown>>

const SUBPACKAGES: readonly (readonly [string, 'models' | Modality, readonly string[], () => Promise<Record<string, unknown>>])[] = [
  ['@xsai/text-chat', 'text', ['chat'], async () => import('@xsai/text-chat')],
  ['@xsai/text-generate-content', 'text', ['generateContent'], async () => import('@xsai/text-generate-content')],
  ['@xsai/text-messages', 'text', ['messages'], async () => import('@xsai/text-messages')],
  ['@xsai/text-responses', 'text', ['responses'], async () => import('@xsai/text-responses')],
  ['@xsai/embed', 'embed', ['embeddings'], async () => import('@xsai/embed')],
  ['@xsai/audio', 'speech', ['speech'], async () => import('@xsai/audio')],
  ['@xsai/audio', 'transcription', ['transcriptions'], async () => import('@xsai/audio')],
  ['@xsai/image', 'image', ['generations'], async () => import('@xsai/image')],
  ['@xsai/decide', 'decision', ['decisions', 'systemone'], async () => import('@xsai/decide')],
  ['@xsai/model', 'models', ['models'], async () => import('@xsai/model')],
]

const tryLoad = async (load: () => Promise<Record<string, unknown>>): Promise<Record<string, unknown> | undefined> => {
  try {
    return await load()
  }
  catch {
    return undefined
  }
}

const collectProtocols = (getModule: (specifier: string) => Record<string, unknown> | undefined): ProtocolAdapters => {
  const protocols: ProtocolAdapters = {}
  for (const [specifier, modality, keys] of SUBPACKAGES) {
    const mod = getModule(specifier)
    if (mod == null)
      continue
    if (modality === 'models') {
      if (typeof mod.models === 'function')
        protocols.models = mod.models as ModelCatalogAdapter
      continue
    }
    const group: ProtocolGroup = protocols[modality] ?? {}
    let added = false
    for (const key of keys) {
      if (typeof mod[key] === 'function') {
        group[key] = mod[key] as Adapter
        added = true
      }
    }
    if (added)
      protocols[modality] = group
  }
  return protocols
}

const defaultCache: { value?: Promise<ProtocolAdapters> } = {}

const loadSubpackages = async (importer?: ModuleImporter): Promise<ProtocolAdapters> => {
  const loaders = new Map<string, () => Promise<Record<string, unknown>>>()
  for (const [specifier, , , load] of SUBPACKAGES) {
    if (!loaders.has(specifier))
      loaders.set(specifier, importer == null ? load : async () => importer(specifier))
  }
  const loaded = new Map<string, Record<string, unknown> | undefined>()
  await Promise.all([...loaders.entries()].map(async ([specifier, load]) => {
    loaded.set(specifier, await tryLoad(load))
  }))
  return collectProtocols(specifier => loaded.get(specifier))
}

const runDiscovery = async (importer?: ModuleImporter): Promise<ProtocolAdapters> => {
  const umbrella = await tryLoad(importer == null ? async () => import('xsai') : async () => importer('xsai'))
  if (umbrella != null) {
    const found = collectProtocols(() => umbrella)
    if (Object.keys(found).length > 0)
      return found
  }
  return loadSubpackages(importer)
}

export const discoverProtocols = async (importer?: ModuleImporter): Promise<ProtocolAdapters> => {
  if (importer != null)
    return runDiscovery(importer)
  defaultCache.value ??= runDiscovery()
  return defaultCache.value
}
