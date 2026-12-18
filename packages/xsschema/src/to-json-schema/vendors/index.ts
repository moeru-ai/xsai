import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'

export type AnySchema = StandardJSONSchemaV1 | StandardSchemaV1

// Vendors type their JSON Schema output differently, so callers narrow it to the type they return.
export interface Converter {
  readonly input: (options: StandardJSONSchemaV1.Options) => object
  readonly output: (options: StandardJSONSchemaV1.Options) => object
}

export type ToConverter = (schema: AnySchema) => Converter

export const errorsUrl = 'https://xsai.js.org/xsschema#errors'

export const tryImport = async <T>(result: Promise<T>, name: string): Promise<Awaited<T>> => {
  try {
    return await result
  }
  catch (cause) {
    throw new Error(`xsschema: Missing dependencies "${name}". see ${errorsUrl}`, { cause })
  }
}

/** Maps a Standard JSON Schema target to the vendor's name for it, or throws if the vendor cannot produce it. */
export const resolveTarget = <T>(vendor: string, targets: Readonly<Record<string, T>>, target: StandardJSONSchemaV1.Target): T => {
  if (!Object.hasOwn(targets, target))
    throw new Error(`xsschema: ${vendor} does not support target "${target}". see ${errorsUrl}`)
  return targets[target]
}

const loadToConverter = async (vendor: string): Promise<ToConverter> => {
  switch (vendor) {
    case 'effect':
      return import('./effect').then(async ({ load }) => load())
    case 'sury':
      return import('./sury').then(async ({ load }) => load())
    case 'valibot':
      return import('./valibot').then(async ({ load }) => load())
    case 'zod':
      return import('./zod').then(async ({ load }) => load())
    default:
      throw new Error(`xsschema: Unsupported schema vendor "${vendor}". see ${errorsUrl}`)
  }
}

const cache = new Map<string, Promise<ToConverter>>()

export const getToConverter = async (vendor: string): Promise<ToConverter> => {
  let toConverter = cache.get(vendor)
  if (toConverter == null) {
    // A failed load stays out of the cache, so a later call can retry it.
    toConverter = loadToConverter(vendor).catch((error: unknown) => {
      cache.delete(vendor)
      throw error
    })
    cache.set(vendor, toConverter)
  }
  return toConverter
}
