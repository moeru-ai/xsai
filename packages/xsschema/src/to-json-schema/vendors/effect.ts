import type { Schema } from 'effect'

import type { ToConverter } from '.'

import { resolveTarget, tryImport } from '.'

const targets = {
  'draft-07': 'jsonSchema7',
  'draft-2020-12': 'jsonSchema2020-12',
} as const

export const load = async (): Promise<ToConverter> => {
  const { JSONSchema, Schema } = await tryImport(import('effect'), 'effect')

  return (standardSchema) => {
    // `Schema.standardSchemaV1` returns a schema class that is also a Standard Schema.
    const schema = standardSchema as object as Schema.Schema<unknown, unknown>

    return {
      // `JSONSchema.make` describes the encoded side, which is what `validate` accepts.
      input: ({ target }) => JSONSchema.make(schema, { target: resolveTarget('effect', targets, target) }),
      output: ({ target }) => JSONSchema.make(Schema.typeSchema(schema), { target: resolveTarget('effect', targets, target) }),
    }
  }
}
