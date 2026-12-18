import type { StandardJSONSchemaV1 } from '@standard-schema/spec'

import type { JsonSchema } from '../types'
import type { AnySchema, Converter } from './vendors'

import { isStandardJSONSchemaV1 } from '../utils/is-standard-json-schema-v1'
import { getToConverter } from './vendors'

export interface ToJsonSchemaOptions {
  mode?: 'input' | 'output'
  target?: StandardJSONSchemaV1.Target
}

/** Returns the library's own Standard JSON Schema converter if it has one, or the xsschema converter for its vendor. */
export const getConverter = async (schema: AnySchema): Promise<Converter> => {
  const { vendor } = schema['~standard']
  // Sury exposes `~standard.jsonSchema` on every schema, but it works only after the Sury converter turns it on.
  if (isStandardJSONSchemaV1(schema) && vendor !== 'sury')
    return schema['~standard'].jsonSchema
  return getToConverter(vendor).then(toConverter => toConverter(schema))
}

/**
 * Converts a Standard Schema to a JSON schema.
 *
 * @note This method is `async` because it has to `await import` the schema vendor's dependencies.
 */
export const toJsonSchema = async (schema: AnySchema, { mode = 'input', target = 'draft-07' }: ToJsonSchemaOptions = {}): Promise<JsonSchema> =>
  getConverter(schema).then(converter => converter[mode]({ target }) as JsonSchema)
