import type { Schema } from '../src'

import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'
import { z as zm } from 'zod/v4-mini'

import * as S from 'sury'
import * as v from 'valibot'

import { toJsonSchema, withJsonSchema } from '../src'

describe('withJsonSchema', () => {
  it('returns a native schema unchanged', async () => {
    const schema = z.object({ name: z.string() })

    expect(await withJsonSchema(schema)).toBe(schema)
  })

  it('turns on Sury support and returns the schema unchanged', async () => {
    const schema = S.schema({ count: S.string.with(S.to, S.number) })

    expect(await withJsonSchema(schema)).toBe(schema)
    expect(schema['~standard'].jsonSchema.output({ target: 'draft-07' })).toMatchObject({ properties: { count: { type: 'number' } } })
  })

  it('adds JSON Schema to a schema without native support', async () => {
    const schema = v.object({ count: v.pipe(v.string(), v.transform(Number), v.number()) })
    const withJson = await withJsonSchema(schema)

    expect(withJson['~standard'].vendor).toBe('valibot')
    const result = withJson['~standard'].validate({ count: '2' })
    expect(result).not.toBeInstanceOf(Promise)
    expect(result).toMatchObject({ value: { count: 2 } })
    expect(withJson['~standard'].jsonSchema.input({ target: 'draft-07' }))
      .toEqual(await toJsonSchema(schema))
    expect(withJson['~standard'].jsonSchema.output({ target: 'draft-2020-12' }))
      .toEqual(await toJsonSchema(schema, { mode: 'output', target: 'draft-2020-12' }))
    expect(() => withJson['~standard'].jsonSchema.input({ target: 'draft-04' })).toThrow('draft-04')
  })

  it('keeps validation and types', async () => {
    const withJson = await withJsonSchema(zm.object({ count: zm.pipe(zm.string(), zm.coerce.number()) }))

    expectTypeOf<Schema.InferInput<typeof withJson>>().toEqualTypeOf<{ count: string }>()
    expectTypeOf<Schema.InferOutput<typeof withJson>>().toEqualTypeOf<{ count: number }>()

    expect(await withJson['~standard'].validate({ count: '2' })).toEqual({ value: { count: 2 } })
    expect(await withJson['~standard'].validate({ count: 2 })).toHaveProperty('issues')
  })

  it('is converted without loading the converter again', async () => {
    const withJson = await withJsonSchema(v.string())

    expect(await toJsonSchema(withJson)).toEqual(await toJsonSchema(v.string()))
  })
})
