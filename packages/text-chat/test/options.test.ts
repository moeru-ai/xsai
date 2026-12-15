import type { JSONSchema7 } from '@xsai/text/internal'

import { tool } from '@xsai/text'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { captureRequests } from '../../text/test/test-utils'
import { chat } from '../src'

describe('chat options', () => {
  it.each([
    ['audio/mpeg', 'mp3'],
    ['audio/wav', 'wav'],
    ['audio/wave', 'wav'],
    ['audio/vnd.wave', 'wav'],
    ['audio/x-flac', 'flac'],
    ['audio/mp4', 'm4a'],
    ['audio/ogg', 'ogg'],
    ['audio/webm;codecs=opus', 'webm'],
  ] as const)('preserves %s audio and its position in mixed user content', async (mediaType, format) => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })
    const data = Uint8Array.from([0, 255, 128, 1, 2]).toBase64()
    const stream = await model({
      input: [{
        content: [
          { text: 'Listen to this:', type: 'text' },
          { data: `data:${mediaType};base64,${data}`, type: 'audio' },
          { text: 'What did you hear?', type: 'text' },
        ],
        role: 'user',
      }],
    })
    await stream.cancel()

    expect(bodies[0].messages).toEqual([{
      content: [
        { text: 'Listen to this:', type: 'text' },
        { input_audio: { data, format }, type: 'input_audio' },
        { text: 'What did you hear?', type: 'text' },
      ],
      role: 'user',
    }])
  })

  it('rejects non-data-URL audio before fetch', async () => {
    const { fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })

    await expect(model({
      input: [{ content: [{ data: 'https://example.com/a.mp3', type: 'audio' }], role: 'user' }],
    })).rejects.toMatchObject({
      code: 'invalid-input',
      message: 'Audio part data must be a base64 audio data: URL',
    })
  })

  it('sends extraBody with the adapter fields', async () => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', extraBody: { thinking: { type: 'disabled' } }, fetch, model: 'm' })
    const stream = await model({ input: 'hi' })
    await stream.cancel()

    expect(bodies[0]).toMatchObject({ model: 'm', stream: true, thinking: { type: 'disabled' } })
  })

  it('maps compatible Chat provider options to request fields', async () => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      parallelToolCalls: false,
      providerOptions: {
        chat: {
          frequencyPenalty: 0.4,
          presencePenalty: -0.2,
          seed: 0,
          topK: 20,
        },
      },
      stopSequences: ['END'],
      tools: [tool({ inputSchema: { type: 'object' }, name: 'weather' })],
    })
    await stream.cancel()

    expect(bodies[0]).toMatchObject({
      frequency_penalty: 0.4,
      parallel_tool_calls: false,
      presence_penalty: -0.2,
      seed: 0,
      stop: ['END'],
      top_k: 20,
    })
    expect(bodies[0]).not.toHaveProperty('providerOptions')
  })

  it('omits parallel_tool_calls without tools and stop for empty stop sequences', async () => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })
    await (await model({ input: 'hi', parallelToolCalls: false, stopSequences: [], tools: [] })).cancel()

    expect(bodies[0]).not.toHaveProperty('parallel_tool_calls')
    expect(bodies[0]).not.toHaveProperty('stop')
    expect(bodies[0]).not.toHaveProperty('tools')
  })

  it('sends serviceTier unchanged and omits it when unset', async () => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })
    await (await model({ input: 'hi', serviceTier: 'flex' })).cancel()
    await (await model({ input: 'hi' })).cancel()

    expect(bodies[0].service_tier).toBe('flex')
    expect(bodies[1]).not.toHaveProperty('service_tier')
  })

  it('maps model options to Chat Completions fields', async () => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 10,
      reasoningEffort: 'low',
      temperature: 0.5,
      toolChoice: { name: 'get_weather' },
      topP: 0.9,
    })
    await stream.cancel()

    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({
      max_tokens: 10,
      reasoning_effort: 'low',
      stream_options: { include_usage: true },
      temperature: 0.5,
      tool_choice: { function: { name: 'get_weather' }, type: 'function' },
      top_p: 0.9,
    })
  })

  it('maps outputFormat to response_format.json_schema', async () => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      outputFormat: {
        description: 'The answer',
        properties: { a: { type: 'string' } },
        required: ['a'],
        title: 'User Profile!',
        type: 'object',
      },
    })
    await stream.cancel()

    expect(bodies[0].response_format).toMatchObject({
      json_schema: {
        description: 'The answer',
        name: 'User_Profile_',
        schema: {
          additionalProperties: false,
          properties: { a: { type: 'string' } },
        },
        strict: true,
      },
      type: 'json_schema',
    })
  })

  it('normalizes strict output and sends tool schemas as given', async () => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })
    const schema: JSONSchema7 = {
      properties: {
        amount: { maximum: 10, minimum: 0, type: 'number' },
        optional: { type: 'string' },
      },
      required: ['amount'],
      type: 'object',
    }
    const stream = await model({
      input: 'hi',
      outputFormat: schema,
      tools: [
        tool({ inputSchema: schema, name: 'measure' }),
        tool({ inputSchema: schema, name: 'strict_measure', strict: true }),
        tool({ inputSchema: schema, name: 'loose_measure', strict: false }),
      ],
    })
    await stream.cancel()

    const normalized = {
      additionalProperties: false,
      properties: {
        amount: { maximum: 10, minimum: 0, type: 'number' },
        optional: { type: 'string' },
      },
      required: ['amount', 'optional'],
      type: 'object',
    }
    expect(bodies[0].response_format).toMatchObject({ json_schema: { schema: normalized } })
    expect(bodies[0].tools).toMatchObject([
      { function: { parameters: schema, strict: false } },
      { function: { parameters: schema, strict: true } },
      { function: { parameters: schema, strict: false } },
    ])
    expect(schema).toEqual({
      properties: {
        amount: { maximum: 10, minimum: 0, type: 'number' },
        optional: { type: 'string' },
      },
      required: ['amount'],
      type: 'object',
    })
  })

  it('accepts a StandardJSONSchemaV1 as outputFormat', async () => {
    const { bodies, fetch } = captureRequests()
    const model = chat({ baseURL: 'https://x/v1/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      outputFormat: z.object({ name: z.string() }).meta({ title: 'user' }),
    })
    await stream.cancel()

    expect(bodies[0].response_format).toMatchObject({
      json_schema: {
        name: 'user',
        schema: {
          additionalProperties: false,
          properties: { name: { type: 'string' } },
        },
        strict: true,
      },
      type: 'json_schema',
    })
  })
})
