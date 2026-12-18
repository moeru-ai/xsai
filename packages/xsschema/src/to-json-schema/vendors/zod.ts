import type { $ZodType } from 'zod/v4/core'

import type { Converter, ToConverter } from '.'

import { errorsUrl, resolveTarget } from '.'

const v4Targets = {
  'draft-07': 'draft-7',
  'draft-2020-12': 'draft-2020-12',
  'openapi-3.0': 'openapi-3.0',
} as const

const v3Targets = {
  'draft-07': 'jsonSchema7',
  'openapi-3.0': 'openApi3',
} as const

export const load = async (): Promise<ToConverter> => {
  // https://zod.dev/library-authors?id=how-to-support-zod-and-zod-mini-simultaneously#how-to-support-zod-and-zod-mini-simultaneously
  const [v4, v3] = await Promise.all([
    import('zod/v4/core').catch(() => undefined),
    import('zod-to-json-schema').catch(() => undefined),
  ])

  return (schema): Converter => {
    // https://zod.dev/library-authors?id=how-to-support-zod-and-zod-mini-simultaneously#how-to-support-zod-3-and-zod-4-simultaneously
    if ('_zod' in schema) {
      if (v4 == null)
        throw new Error(`xsschema: Missing zod v4 dependencies "zod". see ${errorsUrl}`)

      // `z.toJSONSchema(schema)` also returns a Standard JSON Schema, but it converts the output side eagerly
      // and throws on a transform, even when only the input side is needed.
      const convert = (io: 'input' | 'output'): Converter['input'] => ({ target }) =>
        v4.toJSONSchema(schema as object as $ZodType, { io, target: resolveTarget('zod', v4Targets, target) })

      return { input: convert('input'), output: convert('output') }
    }

    if (v3 == null)
      throw new Error(`xsschema: Missing zod v3 dependencies "zod-to-json-schema". see ${errorsUrl}`)

    const zod3Schema = schema as object as Parameters<typeof v3.zodToJsonSchema>[0]

    return {
      input: ({ target }) => v3.zodToJsonSchema(zod3Schema, { target: resolveTarget('zod', v3Targets, target) }),
      // A transform's output cannot be described, so leave it unconstrained instead of advertising its input.
      output: ({ target }) => v3.zodToJsonSchema(zod3Schema, {
        effectStrategy: 'any',
        pipeStrategy: 'output',
        target: resolveTarget('zod', v3Targets, target),
      }),
    }
  }
}
