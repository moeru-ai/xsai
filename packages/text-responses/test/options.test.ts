import type { JSONSchema7 } from '@xsai/text/internal'

import { tool } from '@xsai/text'
import { describe, expect, it } from 'vitest'

import { captureRequests } from '../../text/test/test-utils'
import { responses } from '../src'

describe('responses options', () => {
  it('sends providerOptions.responses.instructions as top-level instructions', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: [{ content: 'be brief', role: 'system' }, { content: 'hi', role: 'user' }],
      providerOptions: { responses: { instructions: 'answer in French' } },
    })
    await stream.cancel()

    expect(bodies[0].instructions).toBe('answer in French')
    expect(bodies[0].input).toEqual([
      { content: 'be brief', role: 'system', type: 'message' },
      { content: 'hi', role: 'user', type: 'message' },
    ])
  })

  it.each([
    'data:audio/mpeg;base64,AP+A',
    'data:audio/wav;base64,AP+A',
    new URL('data:audio/ogg;base64,AP+A'),
  ])('sends audio data URLs as input_audio', async (data) => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: [{
        content: [
          { text: 'transcribe', type: 'text' },
          { data, type: 'audio' },
        ],
        role: 'user',
      }],
    })
    await stream.cancel()

    expect(bodies[0].input).toEqual([{
      content: [
        { text: 'transcribe', type: 'input_text' },
        { audio_url: data.toString(), type: 'input_audio' },
      ],
      role: 'user',
      type: 'message',
    }])
  })

  it('rejects non-data-URL audio before fetch', async () => {
    const { fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })

    await expect(model({
      input: [{ content: [{ data: 'https://example.com/a.mp3', type: 'audio' }], role: 'user' }],
    })).rejects.toMatchObject({
      code: 'invalid-input',
      message: 'Audio part data must be a base64 data: URL',
    })
  })

  it('passes file filename through to input_file', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: [{
        content: [
          { data: 'https://example.com/report.pdf', filename: 'report.pdf', type: 'file' },
          { data: 'data:application/pdf;base64,JVBERi0xLjc=', filename: 'inline.pdf', type: 'file' },
        ],
        role: 'user',
      }],
    })
    await stream.cancel()

    expect(bodies[0].input).toEqual([{
      content: [
        { file_url: 'https://example.com/report.pdf', filename: 'report.pdf', type: 'input_file' },
        { file_data: 'data:application/pdf;base64,JVBERi0xLjc=', filename: 'inline.pdf', type: 'input_file' },
      ],
      role: 'user',
      type: 'message',
    }])
  })

  it('passes file detail through to input_file', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: [{
        content: [
          { data: 'https://example.com/report.pdf', detail: 'high', type: 'file' },
          { data: 'data:application/pdf;base64,JVBERi0xLjc=', detail: 'low', type: 'file' },
        ],
        role: 'user',
      }],
    })
    await stream.cancel()

    expect(bodies[0].input).toEqual([{
      content: [
        { detail: 'high', file_url: 'https://example.com/report.pdf', type: 'input_file' },
        { detail: 'low', file_data: 'data:application/pdf;base64,JVBERi0xLjc=', type: 'input_file' },
      ],
      role: 'user',
      type: 'message',
    }])
  })

  it('does not store responses by default', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({ input: 'hi' })
    await stream.cancel()

    expect(bodies[0].store).toBe(false)
  })

  it('can opt in to storing responses', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({ input: 'hi', providerOptions: { responses: { store: true } } })
    await stream.cancel()

    expect(bodies[0].store).toBe(true)
  })

  it('maps compatible Responses provider options to request fields', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      parallelToolCalls: false,
      providerOptions: {
        responses: {
          frequencyPenalty: 0.4,
          presencePenalty: -0.2,
        },
      },
      tools: [tool({ inputSchema: { type: 'object' }, name: 'weather' })],
    })
    await stream.cancel()

    expect(bodies[0]).toMatchObject({
      frequency_penalty: 0.4,
      parallel_tool_calls: false,
      presence_penalty: -0.2,
    })
    expect(bodies[0]).not.toHaveProperty('providerOptions')
  })

  it('rejects stop sequences before fetch', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })

    await expect(model({ input: 'hi', stopSequences: ['END'] })).rejects.toMatchObject({ code: 'invalid-input' })
    expect(bodies).toHaveLength(0)

    await (await model({ input: 'hi', stopSequences: [] })).cancel()
    expect(bodies[0]).not.toHaveProperty('stop')
  })

  it('omits parallel_tool_calls without tools', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    await (await model({ input: 'hi', parallelToolCalls: false })).cancel()

    expect(bodies[0]).not.toHaveProperty('parallel_tool_calls')
  })

  it('sends serviceTier unchanged and omits it when unset', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    await (await model({ input: 'hi', serviceTier: 'priority' })).cancel()
    await (await model({ input: 'hi' })).cancel()

    expect(bodies[0].service_tier).toBe('priority')
    expect(bodies[1]).not.toHaveProperty('service_tier')
  })

  it('merges Responses tools with local function tools', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      providerOptions: {
        responses: {
          tools: [
            { search_context_size: 'low', type: 'web_search' },
            { type: 'file_search', vector_store_ids: ['vs_1'] },
          ],
        },
      },
      tools: [tool({ inputSchema: { type: 'object' }, name: 'local_tool' })],
    })
    await stream.cancel()

    expect(bodies[0]).not.toHaveProperty('providerOptions')
    expect(bodies[0].tools).toEqual([
      { search_context_size: 'low', type: 'web_search' },
      { type: 'file_search', vector_store_ids: ['vs_1'] },
      {
        name: 'local_tool',
        parameters: { type: 'object' },
        strict: false,
        type: 'function',
      },
    ])
  })

  it('sends tool strict settings and schemas as given', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const schema: JSONSchema7 = { properties: { optional: { type: 'string' } }, type: 'object' }
    const stream = await model({
      input: 'hi',
      tools: [
        tool({ inputSchema: schema, name: 'default' }),
        tool({ inputSchema: schema, name: 'strict', strict: true }),
        tool({ execute: () => 'ok', inputSchema: schema, name: 'loose', strict: false }),
      ],
    })
    await stream.cancel()

    expect(bodies[0].tools).toMatchObject([
      { parameters: schema, strict: false },
      { parameters: schema, strict: true },
      { parameters: schema, strict: false },
    ])
  })

  it('passes provider-specific Responses tools through unchanged', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      providerOptions: {
        responses: {
          tools: [
            { allowed_x_handles: ['xsai'], type: 'x_search' },
            { parameters: { max_results: 3 }, type: 'openrouter:web_search' },
            { type: 'custom:provider_tool', value: true },
          ],
        },
      },
    })
    await stream.cancel()

    expect(bodies[0].tools).toEqual([
      { allowed_x_handles: ['xsai'], type: 'x_search' },
      { parameters: { max_results: 3 }, type: 'openrouter:web_search' },
      { type: 'custom:provider_tool', value: true },
    ])
  })

  it('maps model options to Responses fields', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 10,
      reasoningEffort: 'high',
      temperature: 0.5,
      toolChoice: { name: 'get_weather' },
      topP: 0.9,
    })
    await stream.cancel()

    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({
      max_output_tokens: 10,
      temperature: 0.5,
      tool_choice: { name: 'get_weather', type: 'function' },
      top_p: 0.9,
    })
  })

  it('maps outputFormat to text.format', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      outputFormat: {
        properties: { a: { type: 'string' } },
        required: ['a'],
        title: 'User Profile!',
        type: 'object',
      },
    })
    await stream.cancel()

    expect(bodies[0].text).toMatchObject({
      format: {
        name: 'User_Profile_',
        schema: {
          additionalProperties: false,
          properties: { a: { type: 'string' } },
        },
        strict: true,
        type: 'json_schema',
      },
    })
  })

  it('normalizes strict output with OpenAI constraints', async () => {
    const { bodies, fetch } = captureRequests()
    const model = responses({ baseURL: 'https://x/', fetch, model: 'm' })
    const schema: JSONSchema7 = {
      properties: {
        amount: { maximum: 10, minimum: 0, type: 'number' },
        optional: { type: 'string' },
      },
      required: ['amount'],
      type: 'object',
    }
    const stream = await model({ input: 'hi', outputFormat: schema })
    await stream.cancel()

    expect(bodies[0].text).toMatchObject({
      format: {
        schema: {
          additionalProperties: false,
          properties: {
            amount: { maximum: 10, minimum: 0, type: 'number' },
            optional: { type: 'string' },
          },
          required: ['amount', 'optional'],
          type: 'object',
        },
      },
    })
    expect(schema).toEqual({
      properties: {
        amount: { maximum: 10, minimum: 0, type: 'number' },
        optional: { type: 'string' },
      },
      required: ['amount'],
      type: 'object',
    })
  })
})
