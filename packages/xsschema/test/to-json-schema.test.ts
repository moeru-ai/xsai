import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'

import type { JsonSchema } from '../src'

import { type } from 'arktype'
import { Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { z as z3 } from 'zod/v3'
import { z as z4 } from 'zod/v4'
import { z as zm } from 'zod/v4-mini'

import * as S from 'sury'
import * as v from 'valibot'

import { toJsonSchema } from '../src'

describe('toJsonSchema', () => {
  it('arktype', async () => {
    const schema = type({
      myString: 'string',
      myUnion: 'number | boolean',
    }).describe('My neat object schema')

    const jsonSchema = await toJsonSchema(schema)
    expect(jsonSchema).toMatchSnapshot()
  })

  it('effect', async () => {
    const schema = Schema.Struct({
      myString: Schema.String,
      myUnion: Schema.Union(Schema.Number, Schema.Boolean),
    }).annotations({ description: 'My neat object schema' })

    const jsonSchema = await toJsonSchema(Schema.standardSchemaV1(schema))
    expect(jsonSchema).toMatchSnapshot()
  })

  it('sury', async () => {
    const schema = S.schema({
      myString: S.string,
      myUnion: S.union([S.number, S.boolean]),
    }).with(S.meta, { description: 'My neat object schema' })

    const jsonSchema = await toJsonSchema(schema)
    expect(jsonSchema).toMatchSnapshot()
  })

  it('valibot', async () => {
    const schema = v.pipe(
      v.object({
        myString: v.string(),
        myUnion: v.union([v.number(), v.boolean()]),
      }),
      v.description('My neat object schema'),
    )

    const jsonSchema = await toJsonSchema(schema)
    expect(jsonSchema).toMatchSnapshot()
  })

  it('zod', async () => {
    const zod4Schema = z4.object({
      myString: z4.string(),
      myUnion: z4.union([z4.number(), z4.boolean()]),
    }).describe('My neat object schema')

    const zod4JsonSchema = await toJsonSchema(zod4Schema)
    expect(zod4JsonSchema).toMatchSnapshot()

    const zod3Schema = z.object({
      myString: z.string(),
      myUnion: z.union([z.number(), z.boolean()]),
    }).describe('My neat object schema')

    const zod3JsonSchema = await toJsonSchema(zod3Schema)
    expect(zod3JsonSchema).toMatchSnapshot()

    const zodMiniSchema = zm.object({
      myString: zm.string(),
      myUnion: zm.union([zm.number(), zm.boolean()]),
    })

    const zodMiniJsonSchema = await toJsonSchema(zodMiniSchema)
    expect(zodMiniJsonSchema).toMatchSnapshot()
  })
})

describe('toJsonSchema mode', () => {
  const expectModes = async (schema: Parameters<typeof toJsonSchema>[0], input: JsonSchema, output: JsonSchema) => {
    expect(await toJsonSchema(schema)).toMatchObject(input)
    expect(await toJsonSchema(schema, { mode: 'input' })).toMatchObject(input)
    expect(await toJsonSchema(schema, { mode: 'output' })).toMatchObject(output)
  }

  const numberFromString = {
    input: { properties: { n: { type: 'string' } } },
    output: { properties: { n: { type: 'number' } } },
  } satisfies Record<string, JsonSchema>

  it('arktype', async () => {
    await expectModes(type({ n: 'string.numeric.parse' }), numberFromString.input, numberFromString.output)
  })

  it('effect', async () => {
    const schema = Schema.standardSchemaV1(Schema.Struct({ n: Schema.NumberFromString }))
    const output = await toJsonSchema(schema, { mode: 'output' })
    expect(output).toMatchObject(numberFromString.output)
    // The input side keeps Effect's named definition for the transformation.
    expect(await toJsonSchema(schema)).toMatchObject({ $defs: { NumberFromString: { type: 'string' } } })
  })

  it('sury', async () => {
    await expectModes(S.schema({ n: S.string.with(S.to, S.number) }), numberFromString.input, numberFromString.output)
  })

  it('valibot', async () => {
    const schema = v.object({ n: v.pipe(v.string(), v.transform(Number), v.number()) })
    await expectModes(schema, numberFromString.input, numberFromString.output)
  })

  it('zod', async () => {
    await expectModes(z4.object({ n: z4.string().pipe(z4.coerce.number()) }), numberFromString.input, numberFromString.output)
  })

  it('zod mini', async () => {
    await expectModes(zm.object({ n: zm.pipe(zm.string(), zm.coerce.number()) }), numberFromString.input, numberFromString.output)
  })

  it('zod 3', async () => {
    await expectModes(z3.object({ n: z3.string().pipe(z3.coerce.number()) }), {}, numberFromString.output)
    // A transform's output is unconstrained.
    expect(await toJsonSchema(z3.object({ n: z3.string().transform(Number) }), { mode: 'output' }))
      .toMatchObject({ properties: { n: {} } })
  })
})

describe('toJsonSchema target', () => {
  it('defaults to draft-07', async () => {
    expect(await toJsonSchema(v.string())).toMatchObject({ $schema: 'http://json-schema.org/draft-07/schema#' })
  })

  it.each([
    ['arktype', type('string')],
    ['effect', Schema.standardSchemaV1(Schema.String)],
    ['sury', S.string],
    ['valibot', v.string()],
    ['zod', z4.string()],
    ['zod mini', zm.string()],
  ])('%s supports draft-2020-12', async (_, schema) => {
    expect(await toJsonSchema(schema, { target: 'draft-2020-12' }))
      .toMatchObject({ $schema: 'https://json-schema.org/draft/2020-12/schema' })
  })

  it.each([
    ['sury', S.string],
    ['valibot', v.string()],
    ['zod', z4.string()],
    ['zod mini', zm.string()],
    ['zod 3', z3.string()],
  ])('%s supports openapi-3.0', async (_, schema) => {
    const jsonSchema = await toJsonSchema(schema, { target: 'openapi-3.0' })
    expect(jsonSchema).toMatchObject({ type: 'string' })
    expect(jsonSchema).not.toHaveProperty('$schema')
  })

  it.each([
    ['effect', Schema.standardSchemaV1(Schema.String), 'openapi-3.0'],
    ['zod 3', z3.string(), 'draft-2020-12'],
  ])('%s rejects target %s', async (vendor, schema, target) => {
    await expect(toJsonSchema(schema, { target }))
      .rejects
      .toThrow(`xsschema: ${vendor.split(' ')[0]} does not support target "${target}".`)
  })

  it.each([
    ['sury', S.string],
    ['valibot', v.string()],
  ])('%s rejects an unsupported target', async (_, schema) => {
    await expect(toJsonSchema(schema, { target: 'draft-04' })).rejects.toThrow('draft-04')
  })
})

describe('toJsonSchema Standard JSON Schema', () => {
  it('accepts a schema that only implements Standard JSON Schema', async () => {
    const schema: StandardJSONSchemaV1 = {
      '~standard': {
        jsonSchema: {
          input: ({ target }) => ({ mode: 'input', target }),
          output: ({ target }) => ({ mode: 'output', target }),
        },
        vendor: 'example',
        version: 1,
      },
    }

    expect(await toJsonSchema(schema, { mode: 'output', target: 'draft-2020-12' }))
      .toEqual({ mode: 'output', target: 'draft-2020-12' })
  })

  it('rejects an unknown library without Standard JSON Schema', async () => {
    const schema: StandardSchemaV1 = { '~standard': { validate: value => ({ value }), vendor: 'example', version: 1 } }

    await expect(toJsonSchema(schema)).rejects.toThrow('xsschema: Unsupported schema vendor "example".')
  })
})
