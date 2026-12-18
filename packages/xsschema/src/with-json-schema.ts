import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'

import { getConverter } from './to-json-schema'
import { isStandardJSONSchemaV1 } from './utils/is-standard-json-schema-v1'

/**
 * Adds Standard JSON Schema support to a Standard Schema, so it can both validate data and describe it as JSON Schema.
 *
 * Returns the schema itself when the library's own support works without a wrapper.
 */
export const withJsonSchema = async <Input, Output>(schema: StandardSchemaV1<Input, Output>): Promise<StandardJSONSchemaV1<Input, Output> & StandardSchemaV1<Input, Output>> => {
  // Loading the converter also does any setup that the library's own support needs.
  const converter = await getConverter(schema)
  if (isStandardJSONSchemaV1(schema) && schema['~standard'].jsonSchema === converter)
    return schema

  const { types, vendor, version } = schema['~standard']

  return {
    '~standard': {
      // Vendor converters return JSON Schema objects; the spec types them as records.
      jsonSchema: converter as StandardJSONSchemaV1.Converter,
      types,
      validate: async (value, options) => schema['~standard'].validate(value, options),
      vendor,
      version,
    },
  }
}
