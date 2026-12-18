import type * as Effect4 from 'effect'
import type * as Effect3 from 'effect3'

import type { ToConverter } from '.'

import { resolveTarget, tryImport } from '.'

type EffectModule = typeof Effect3 | typeof Effect4

const isEffect4 = (effect: EffectModule): effect is typeof Effect4 =>
  'toStandardJSONSchemaV1' in effect.Schema

const effect3Targets = {
  'draft-07': 'jsonSchema7',
  'draft-2020-12': 'jsonSchema2020-12',
} as const

export const load = async (): Promise<ToConverter> => {
  // `effect3` only provides the Effect 3 types; at runtime the user's `effect` is either version.
  // The explicit type argument keeps TypeScript from narrowing the module to Effect 4.
  const effect = await tryImport<EffectModule>(import('effect'), 'effect')

  // Effect 4 implements Standard JSON Schema through its own adapter.
  if (isEffect4(effect))
    return schema => effect.Schema.toStandardJSONSchemaV1(schema as object as Effect4.Schema.Top)['~standard'].jsonSchema

  const { JSONSchema, Schema } = effect

  return (standardSchema) => {
    // `Schema.standardSchemaV1` returns a schema class that is also a Standard Schema.
    const schema = standardSchema as object as Effect3.Schema.Schema<unknown, unknown>

    return {
      // `JSONSchema.make` describes the encoded side, which is what `validate` accepts.
      input: ({ target }) => JSONSchema.make(schema, { target: resolveTarget('effect', effect3Targets, target) }),
      output: ({ target }) => JSONSchema.make(Schema.typeSchema(schema), { target: resolveTarget('effect', effect3Targets, target) }),
    }
  }
}
