import type { Schema } from 'sury'

import type { ToConverter } from '.'

import { tryImport } from '.'

export const load = async (): Promise<ToConverter> => {
  const { enableStandardJSONSchema } = await tryImport(import('sury'), 'sury')
  // Sury's `~standard.jsonSchema` methods throw until this global switch is on.
  enableStandardJSONSchema()

  return schema => (schema as Schema<unknown, unknown>)['~standard'].jsonSchema
}
