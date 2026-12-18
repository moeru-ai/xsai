import type { BaseIssue, BaseSchema } from 'valibot'

import type { ToConverter } from '.'

import { resolveTarget, tryImport } from '.'

const targets = {
  'draft-07': 'draft-07',
  'draft-2020-12': 'draft-2020-12',
  'openapi-3.0': 'openapi-3.0',
} as const

export const load = async (): Promise<ToConverter> => {
  const { toJsonSchema } = await tryImport(import('@valibot/to-json-schema'), '@valibot/to-json-schema')

  return (standardSchema) => {
    const schema = standardSchema as BaseSchema<unknown, unknown, BaseIssue<unknown>>

    return {
      input: ({ target }) => toJsonSchema(schema, { target: resolveTarget('valibot', targets, target), typeMode: 'input' }),
      output: ({ target }) => toJsonSchema(schema, { target: resolveTarget('valibot', targets, target), typeMode: 'output' }),
    }
  }
}
