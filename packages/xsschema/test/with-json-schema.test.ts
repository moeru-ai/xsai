import type { StandardSchemaV1 } from '@standard-schema/spec'

import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'
import { z as zm } from 'zod/v4-mini'

import * as v from 'valibot'

import { toJsonSchema, withJsonSchema } from '../src'

describe('withJsonSchema', () => {
  it('returns a native schema unchanged', async () => {
    const schema = z.object({ name: z.string() })

    expect(await withJsonSchema(schema)).toBe(schema)
  })

  it('adds JSON Schema to a schema without native support', async () => {
    const schema = v.object({ count: v.pipe(v.string(), v.transform(Number), v.number()) })
    const withJson = await withJsonSchema(schema)

    expect(withJson['~standard'].vendor).toBe('valibot')
    expect(withJson['~standard'].jsonSchema.input({ target: 'draft-07' }))
      .toEqual(await toJsonSchema(schema))
    expect(withJson['~standard'].jsonSchema.output({ target: 'draft-2020-12' }))
      .toEqual(await toJsonSchema(schema, { mode: 'output', target: 'draft-2020-12' }))
    expect(() => withJson['~standard'].jsonSchema.input({ target: 'draft-04' }))
      .toThrow('xsschema: valibot does not support target "draft-04".')
  })

  it('keeps validation and types', async () => {
    const withJson = await withJsonSchema(zm.object({ count: zm.pipe(zm.string(), zm.coerce.number()) }))

    expectTypeOf<StandardSchemaV1.InferInput<typeof withJson>>().toEqualTypeOf<{ count: string }>()
    expectTypeOf<StandardSchemaV1.InferOutput<typeof withJson>>().toEqualTypeOf<{ count: number }>()

    expect(await withJson['~standard'].validate({ count: '2' })).toEqual({ value: { count: 2 } })
    expect(await withJson['~standard'].validate({ count: 2 })).toHaveProperty('issues')
  })

  it('is converted without loading the converter again', async () => {
    const withJson = await withJsonSchema(v.string())

    expect(await toJsonSchema(withJson)).toEqual(await toJsonSchema(v.string()))
  })
})
