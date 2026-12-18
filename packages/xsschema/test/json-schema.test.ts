import type { JsonSchema } from '../src'

import { describe, expect, it } from 'vitest'

import * as v from 'valibot'

import { strictJsonSchema, toJsonSchema } from '../src'

describe('strictJsonSchema', () => {
  it('basic', async () => {
    const schema = v.pipe(
      v.object({
        myString: v.string(),
        myUnion: v.union([v.number(), v.boolean()]),
      }),
      v.description('My neat object schema'),
    )

    expect(strictJsonSchema(await toJsonSchema(schema))).toMatchSnapshot()
  })

  it('nested', async () => {
    const schema = v.object({
      foo: v.object({
        bar: v.string(),
        baz: v.object({
          qux: v.string(),
        }),
      }),
    })

    expect(strictJsonSchema(await toJsonSchema(schema))).toMatchSnapshot()
  })

  // Dependents rely on this exact scope, so a change here is breaking.
  it('closes only the root and properties whose type is object', () => {
    const item: JsonSchema = { properties: { a: { type: 'string' } }, type: 'object' }
    const schema: JsonSchema = {
      definitions: { item },
      properties: {
        list: { items: item, type: 'array' },
        nested: { properties: { inner: item }, type: 'object' },
        ref: { $ref: '#/definitions/item' },
        union: { anyOf: [item, { type: 'null' }] },
        untyped: { properties: { a: { type: 'string' } } },
      },
      type: 'object',
    }

    expect(strictJsonSchema(schema)).toEqual({
      additionalProperties: false,
      definitions: { item },
      properties: {
        list: { items: item, type: 'array' },
        nested: {
          additionalProperties: false,
          properties: { inner: { ...item, additionalProperties: false } },
          type: 'object',
        },
        ref: { $ref: '#/definitions/item' },
        union: { anyOf: [item, { type: 'null' }] },
        untyped: { properties: { a: { type: 'string' } } },
      },
      type: 'object',
    })
  })

  it('does not change required or the input', () => {
    const schema: JsonSchema = {
      properties: { a: { type: 'string' }, b: { properties: {}, type: 'object' } },
      required: ['a'],
      type: 'object',
    }
    const copy = structuredClone(schema)

    expect(strictJsonSchema(schema)).toMatchObject({ required: ['a'] })
    expect(strictJsonSchema(schema).properties?.b).not.toHaveProperty('required')
    expect(schema).toEqual(copy)
  })

  it('closes a schema without properties', () => {
    expect(strictJsonSchema({ type: 'object' })).toEqual({ additionalProperties: false, properties: undefined, type: 'object' })
  })
})
