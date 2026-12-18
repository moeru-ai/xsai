import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'

import { getConverter } from './to-json-schema'
import { isStandardJSONSchemaV1 } from './utils/is-standard-json-schema-v1'

/** Adds Standard JSON Schema support to a schema and keeps its validation, for example for `tool()`. */
export const withJsonSchema = async <Input, Output>(schema: StandardSchemaV1<Input, Output>): Promise<StandardJSONSchemaV1<Input, Output> & StandardSchemaV1<Input, Output>> => {
  const converter = await getConverter(schema)
  if (isStandardJSONSchemaV1(schema) && schema['~standard'].jsonSchema === converter)
    return schema

  const { types, vendor, version } = schema['~standard']

  return {
    '~standard': {
      jsonSchema: converter as StandardJSONSchemaV1.Converter,
      types,
      validate: (value, options): ReturnType<StandardSchemaV1.Props<Input, Output>['validate']> => schema['~standard'].validate(value, options),
      vendor,
      version,
    },
  }
}
