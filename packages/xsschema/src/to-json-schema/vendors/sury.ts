import type { Schema } from 'sury'

import type { ToConverter } from '.'

import { resolveTarget, tryImport } from '.'

const targets = { 'draft-07': true } as const

export const load = async (): Promise<ToConverter> => {
  const { reverse, toJSONSchema } = await tryImport(import('sury'), 'sury')

  return (standardSchema) => {
    const schema = standardSchema as Schema<unknown, unknown>

    return {
      input: ({ target }) => {
        resolveTarget('sury', targets, target)
        return toJSONSchema(schema)
      },
      output: ({ target }) => {
        resolveTarget('sury', targets, target)
        return toJSONSchema(reverse(schema))
      },
    }
  }
}
