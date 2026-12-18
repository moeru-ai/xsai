import type { BaseIssue, BaseSchema } from 'valibot'

import type { ToConverter } from '.'

import { tryImport } from '.'

export const load = async (): Promise<ToConverter> => {
  const { toStandardJsonSchema } = await tryImport(import('@valibot/to-json-schema'), '@valibot/to-json-schema')

  return schema => toStandardJsonSchema(schema as BaseSchema<unknown, unknown, BaseIssue<unknown>>)['~standard'].jsonSchema
}
