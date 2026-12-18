import { Schema } from 'effect3'
import { describe, expect, it, vi } from 'vitest'

import { toJsonSchema } from '../src'

// Run the converter against Effect 3, which the workspace installs as `effect3`.
vi.mock('effect', async () => import('effect3'))

describe('toJsonSchema with Effect 3', () => {
  const schema = Schema.standardSchemaV1(Schema.Struct({ n: Schema.NumberFromString }))

  it('converts the encoded side as input', async () => {
    // The input side keeps Effect's named definition for the transformation.
    expect(await toJsonSchema(schema)).toMatchObject({
      $defs: { NumberFromString: { type: 'string' } },
      $schema: 'http://json-schema.org/draft-07/schema#',
      properties: { n: { $ref: '#/$defs/NumberFromString' } },
    })
  })

  it('converts the type side as output', async () => {
    expect(await toJsonSchema(schema, { mode: 'output' })).toMatchObject({ properties: { n: { type: 'number' } } })
  })

  it('supports draft-2020-12', async () => {
    expect(await toJsonSchema(schema, { target: 'draft-2020-12' }))
      .toMatchObject({ $schema: 'https://json-schema.org/draft/2020-12/schema' })
  })

  it('rejects openapi-3.0', async () => {
    await expect(toJsonSchema(schema, { target: 'openapi-3.0' }))
      .rejects
      .toThrow('xsschema: effect does not support target "openapi-3.0".')
  })
})
