import type { JSONSchema7 } from 'json-schema'

export type ToJsonSchemaFn = (schema: unknown) => JSONSchema7 | Promise<JSONSchema7>

export const missingDependenciesUrl = 'https://xsai.js.org/xsschema#errors'

export const tryImport = async <T>(result: Promise<T>, name: string): Promise<Awaited<T>> => {
  try {
    return await result
  }
  catch (cause) {
    throw new Error(`xsschema: Missing dependencies "${name}". see ${missingDependenciesUrl}`, { cause })
  }
}

const loadToJsonSchemaFn = async (vendor: string): Promise<ToJsonSchemaFn> => {
  switch (vendor) {
    case 'arktype':
      return import('./arktype')
        .then(async ({ getToJsonSchemaFn }) => getToJsonSchemaFn())
    case 'effect':
      return import('./effect')
        .then(async ({ getToJsonSchemaFn }) => getToJsonSchemaFn())
    case 'sury':
      return import('./sury')
        .then(async ({ getToJsonSchemaFn }) => getToJsonSchemaFn())
    case 'valibot':
      return import('./valibot')
        .then(async ({ getToJsonSchemaFn }) => getToJsonSchemaFn())
    case 'zod':
      return import('./zod')
        .then(async ({ getToJsonSchemaFn }) => getToJsonSchemaFn())
    default:
      throw new Error(`xsschema: Unsupported schema vendor "${vendor}". see ${missingDependenciesUrl}`)
  }
}

const cache = new Map<string, Promise<ToJsonSchemaFn>>()

export const getToJsonSchemaFn = async (vendor: string): Promise<ToJsonSchemaFn> => {
  let fn = cache.get(vendor)
  if (fn == null) {
    // A failed load stays out of the cache, so a later call can retry it.
    fn = loadToJsonSchemaFn(vendor).catch((error: unknown) => {
      cache.delete(vendor)
      throw error
    })
    cache.set(vendor, fn)
  }
  return fn
}
