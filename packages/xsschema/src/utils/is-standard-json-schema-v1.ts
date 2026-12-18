import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'

export const isStandardJSONSchemaV1 = <T extends StandardJSONSchemaV1 | StandardSchemaV1>(schema: T): schema is StandardJSONSchemaV1 & T =>
  'jsonSchema' in schema['~standard']
