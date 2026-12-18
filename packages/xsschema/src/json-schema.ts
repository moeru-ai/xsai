import type { JsonSchema } from './types'

/** Returns the JSON Schema unchanged. */
export const jsonSchema = (schema: JsonSchema) => schema

/** Sets `additionalProperties: false` on the root and on each property whose `type` is `'object'`. */
export const strictJsonSchema = (schema: JsonSchema): JsonSchema => ({
  ...schema,
  additionalProperties: false,
  properties: schema.properties != null
    ? Object.fromEntries(
        Object.entries(schema.properties)
          .map(([k, v]) => [
            k,
            v != null && typeof v === 'object' && 'type' in v && v.type === 'object'
              ? strictJsonSchema(v)
              : v,
          ]),
      )
    : schema.properties,
})
