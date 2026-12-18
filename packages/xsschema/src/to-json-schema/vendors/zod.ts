import type { JSONSchema7 } from 'json-schema'
import type { ZodTypeAny } from 'zod/v3'
import type { $ZodType } from 'zod/v4/core'

import type { ToJsonSchemaFn } from '.'

import { missingDependenciesUrl } from '.'

export const getToJsonSchemaFn = async (): Promise<ToJsonSchemaFn> => {
  // https://zod.dev/library-authors?id=how-to-support-zod-and-zod-mini-simultaneously#how-to-support-zod-and-zod-mini-simultaneously
  const [v4, v3] = await Promise.all([
    import('zod/v4/core').catch(() => undefined),
    import('zod-to-json-schema').catch(() => undefined),
  ])

  return (schema): JSONSchema7 => {
    // https://zod.dev/library-authors?id=how-to-support-zod-and-zod-mini-simultaneously#how-to-support-zod-3-and-zod-4-simultaneously
    if ('_zod' in (schema as $ZodType | ZodTypeAny)) {
      if (v4 == null)
        throw new Error(`xsschema: Missing zod v4 dependencies "zod". see ${missingDependenciesUrl}`)
      // Zod v4 defaults to Draft 2020-12, but we need Draft 07
      return v4.toJSONSchema(schema as $ZodType, { target: 'draft-7' }) as JSONSchema7
    }

    if (v3 == null)
      throw new Error(`xsschema: Missing zod v3 dependencies "zod-to-json-schema". see ${missingDependenciesUrl}`)
    return v3.zodToJsonSchema(schema as Parameters<typeof v3.zodToJsonSchema>[0]) as JSONSchema7
  }
}
