import type { ProtocolMap } from './provider'
import type { Adapter } from './types'

export type ModuleImporter = (specifier: string) => Promise<Record<string, unknown>>

const SUBPACKAGE_EXPORTS: readonly (readonly [string, readonly string[]])[] = [
  ['@xsai/text-chat', ['chat']],
  ['@xsai/text-messages', ['messages']],
  ['@xsai/text-responses', ['responses']],
  ['@xsai/embed', ['embeddings']],
  ['@xsai/audio', ['speech', 'transcriptions']],
  ['@xsai/image', ['generations']],
  ['@xsai/decide', ['decisions', 'systemone']],
]

const ALL_XSAI_KEYS = SUBPACKAGE_EXPORTS.flatMap(([, keys]) => keys)

// Indirect dynamic import prevents bundlers from failing when optional peer packages are not installed.
const defaultImport: ModuleImporter = async specifier => import(/* @vite-ignore */ specifier) as Promise<Record<string, unknown>>

const pickAdapters = (mod: Record<string, unknown>, keys: readonly string[]): ProtocolMap => {
  const result: ProtocolMap = {}
  for (const key of keys) {
    const candidate = mod[key]
    if (typeof candidate === 'function')
      result[key] = candidate as Adapter
  }
  return result
}

const tryImport = async (importer: ModuleImporter, specifier: string): Promise<Record<string, unknown> | undefined> => {
  try {
    return await importer(specifier)
  }
  catch {
    return undefined
  }
}

/**
 * Attempts to load installed xsAI protocol factories without requiring them as hard dependencies.
 * Tries the umbrella `xsai` package first, then silently falls back to individual `@xsai/*` subpackages.
 */
export const discoverProtocols = async (importer: ModuleImporter = defaultImport): Promise<ProtocolMap> => {
  const umbrella = await tryImport(importer, 'xsai')
  if (umbrella !== undefined) {
    const found = pickAdapters(umbrella, ALL_XSAI_KEYS)
    if (Object.keys(found).length > 0)
      return found
  }

  const settled = await Promise.all(
    SUBPACKAGE_EXPORTS.map(async ([specifier, keys]) => {
      const mod = await tryImport(importer, specifier)
      return mod === undefined ? {} : pickAdapters(mod, keys)
    }),
  )

  return Object.assign({}, ...settled) as ProtocolMap
}
