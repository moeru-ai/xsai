import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'

import type { JsonSchema } from '../types'
import type { Converter } from './vendors'

import { isStandardJSONSchemaV1 } from '../utils/is-standard-json-schema-v1'
import { getToConverter } from './vendors'

export interface ToJsonSchemaOptions {
  mode?: 'input' | 'output'
  target?: StandardJSONSchemaV1.Target
}

export const getConverter = async (schema: StandardSchemaV1): Promise<Converter> =>
  isStandardJSONSchemaV1(schema)
    ? schema['~standard'].jsonSchema
    : getToConverter(schema['~standard'].vendor).then(toConverter => toConverter(schema))

/**
 * Converts a Standard Schema to a JSON schema.
 *
 * @note This method is `async` because it has to `await import` the schema vendor's dependencies.
 */
export const toJsonSchema = async (schema: StandardSchemaV1, { mode = 'input', target = 'draft-07' }: ToJsonSchemaOptions = {}): Promise<JsonSchema> =>
  getConverter(schema).then(converter => converter[mode]({ target }) as JsonSchema)
