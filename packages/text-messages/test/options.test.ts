import type { JSONSchema7 } from '@xsai/text/internal'

import type { MessagesCacheControl, MessagesThinkingConfig } from '../src'

import { tool, XSAIError } from '@xsai/text'
import { describe, expect, it, vi } from 'vitest'

import { captureRequests } from '../../text/test/test-utils'
import { messages } from '../src'

describe('messages options', () => {
  it.each(['audio/mpeg', 'audio/wav'] as const)('rejects %s audio before fetch', async (mediaType) => {
    const fetch = vi.fn()
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })

    await expect(model({
      input: [{ content: [{ data: `data:${mediaType};base64,AP+A`, type: 'audio' }], role: 'user' }],
      maxOutputTokens: 10,
    })).rejects.toMatchObject({
      code: 'invalid-input',
      message: 'Audio parts are not supported on the Messages API',
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends to the path override', async () => {
    const urls: string[] = []
    const { fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({
      baseURL: 'https://example.com/v1',
      fetch: async (request) => {
        urls.push(request.url)
        return fetch(request)
      },
      model: 'm',
      path: 'custom/messages',
    })
    const stream = await model({ input: 'hi', maxOutputTokens: 10 })
    await stream.cancel()

    expect(urls).toStrictEqual(['https://example.com/v1/custom/messages'])
  })

  it('maps Messages stop sequences to the request', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 10,
      stopSequences: ['END'],
    })
    await stream.cancel()

    expect(bodies[0].stop_sequences).toEqual(['END'])
    expect(bodies[0]).not.toHaveProperty('providerOptions')

    await (await model({ input: 'hi', maxOutputTokens: 10, stopSequences: [] })).cancel()
    expect(bodies[1]).not.toHaveProperty('stop_sequences')
  })

  it('maps parallelToolCalls false to disable_parallel_tool_use on tool_choice', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const tools = [tool({ inputSchema: { type: 'object' }, name: 'weather' })]
    const send = async (options: Partial<Parameters<typeof model>[0]>) =>
      (await model({ input: 'hi', maxOutputTokens: 10, ...options })).cancel()

    await send({ parallelToolCalls: false, tools })
    await send({ parallelToolCalls: false, toolChoice: 'required', tools })
    await send({ parallelToolCalls: false, toolChoice: { name: 'weather' }, tools })
    await send({ parallelToolCalls: false, toolChoice: 'none', tools })
    await send({ parallelToolCalls: false })
    await send({ parallelToolCalls: true, tools })

    expect(bodies.map(body => body.tool_choice)).toEqual([
      { disable_parallel_tool_use: true, type: 'auto' },
      { disable_parallel_tool_use: true, type: 'any' },
      { disable_parallel_tool_use: true, name: 'weather', type: 'tool' },
      { type: 'none' },
      undefined,
      undefined,
    ])
  })

  it('sends serviceTier unchanged and omits it when unset', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    await (await model({ input: 'hi', maxOutputTokens: 10, serviceTier: 'standard_only' })).cancel()
    await (await model({ input: 'hi', maxOutputTokens: 10 })).cancel()

    expect(bodies[0].service_tier).toBe('standard_only')
    expect(bodies[1]).not.toHaveProperty('service_tier')
  })

  it('sends provider tools, beta headers, and MCP servers with local tools', async () => {
    let requestBody: Record<string, unknown> | undefined
    let requestHeaders: Headers | undefined
    const requestFetch = async (request: Request) => {
      requestBody = JSON.parse(await request.text()) as Record<string, unknown>
      requestHeaders = request.headers
      return new Response('data: {"type":"message_stop"}\n\n')
    }
    const model = messages({ baseURL: 'https://x/', fetch: requestFetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 10,
      providerOptions: {
        messages: {
          betas: ['mcp-client-2025-11-20'],
          mcpServers: [{ name: 'docs', type: 'url', url: 'https://mcp.example.com' }],
          tools: [
            { max_uses: 3, name: 'web_search', type: 'web_search_20250305' },
            { mcp_server_name: 'docs', type: 'mcp_toolset' },
            { name: 'tool_search_tool_bm25', type: 'tool_search_tool_bm25_20251119' },
          ],
        },
      },
      tools: [tool({ inputSchema: { type: 'object' }, name: 'local_tool' })],
    })
    await stream.cancel()

    expect(requestHeaders?.get('anthropic-beta')).toBe('mcp-client-2025-11-20')
    expect(requestBody).not.toHaveProperty('providerOptions')
    expect(requestBody?.mcp_servers).toEqual([{ name: 'docs', type: 'url', url: 'https://mcp.example.com' }])
    expect(requestBody?.tools).toEqual([
      { max_uses: 3, name: 'web_search', type: 'web_search_20250305' },
      { mcp_server_name: 'docs', type: 'mcp_toolset' },
      { name: 'tool_search_tool_bm25', type: 'tool_search_tool_bm25_20251119' },
      {
        input_schema: { type: 'object' },
        name: 'local_tool',
      },
    ])
  })

  it('maps model options to Messages fields', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 10,
      reasoningEffort: 'max',
      temperature: 0.5,
      toolChoice: { name: 'get_weather' },
      topP: 0.9,
    })
    await stream.cancel()

    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({
      max_tokens: 10,
      output_config: { effort: 'max' },
      temperature: 0.5,
      tool_choice: { name: 'get_weather', type: 'tool' },
      top_p: 0.9,
    })
    expect(bodies[0]).not.toHaveProperty('effort')
    expect(bodies[0]).not.toHaveProperty('thinking')
    expect(bodies[0]).not.toHaveProperty('cache_control')
  })

  it('sends adaptive thinking alongside effort and structured output', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 4096,
      outputFormat: { properties: { answer: { type: 'string' } }, required: ['answer'], type: 'object' },
      providerOptions: { messages: { thinking: { display: 'summarized', type: 'adaptive' } } },
      reasoningEffort: 'high',
    })
    await stream.cancel()

    expect(bodies[0].thinking).toEqual({ display: 'summarized', type: 'adaptive' })
    expect(bodies[0].output_config).toMatchObject({ effort: 'high', format: { type: 'json_schema' } })
    expect(bodies[0]).not.toHaveProperty('providerOptions')
  })

  it.each([
    { type: 'ephemeral' },
    { ttl: '5m', type: 'ephemeral' },
    { ttl: '1h', type: 'ephemeral' },
  ] satisfies MessagesCacheControl[])('sends cache control %j alongside thinking and effort', async (cacheControl) => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 4096,
      outputFormat: { properties: { answer: { type: 'string' } }, required: ['answer'], type: 'object' },
      providerOptions: { messages: { cacheControl, thinking: { type: 'adaptive' } } },
      reasoningEffort: 'high',
    })
    await stream.cancel()

    expect(bodies[0].cache_control).toEqual(cacheControl)
    expect(bodies[0].thinking).toEqual({ type: 'adaptive' })
    expect(bodies[0].output_config).toMatchObject({ effort: 'high', format: { type: 'json_schema' } })
    expect(bodies[0]).not.toHaveProperty('providerOptions')
    expect(bodies[0]).not.toHaveProperty('cacheControl')
  })

  it.each([
    { budget_tokens: 2048, display: 'omitted', type: 'enabled' },
    { display: 'omitted', type: 'adaptive' },
    { type: 'disabled' },
    { type: 'between_tools' },
  ] satisfies MessagesThinkingConfig[])('sends $type thinking without setting effort', async (thinking) => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 4096,
      providerOptions: { messages: { thinking } },
    })
    await stream.cancel()

    expect(bodies[0].thinking).toEqual(thinking)
    expect(bodies[0]).not.toHaveProperty('output_config')
  })

  it('maps required toolChoice to any and rejects missing maxOutputTokens', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })

    await expect(model({ input: 'hi' })).rejects.toThrow(XSAIError)
    await expect(model({ input: 'hi' })).rejects.toMatchObject({
      code: 'invalid-input',
      message: 'maxOutputTokens is required for the Messages API',
    })

    const stream = await model({ input: 'hi', maxOutputTokens: 10, toolChoice: 'required' })
    await stream.cancel()
    expect(bodies[0]).toMatchObject({ tool_choice: { type: 'any' } })
  })

  it('maps outputFormat to output_config.format and merges with effort', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 10,
      outputFormat: {
        properties: {
          amount: { maximum: 10, minimum: 0, type: 'number' },
          optional: { type: 'string' },
        },
        required: ['amount'],
        title: 'answer',
        type: 'object',
      },
      reasoningEffort: 'high',
    })
    await stream.cancel()

    expect(bodies[0].output_config).toMatchObject({
      effort: 'high',
      format: {
        schema: {
          additionalProperties: false,
          properties: {
            amount: { type: 'number' },
            optional: { type: 'string' },
          },
          required: ['amount'],
        },
        type: 'json_schema',
      },
    })
  })

  it('sends tool schemas as given', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const schema: JSONSchema7 = {
      properties: {
        amount: { maximum: 10, minimum: 0, type: 'number' },
        data: { additionalProperties: { type: 'string' }, type: 'object' },
        list: { items: { type: 'string' }, maxItems: 3, minItems: 2, type: 'array' },
        optional: { type: 'string' },
      },
      required: ['amount'],
      type: 'object',
    }

    const stream = await model({
      input: 'hi',
      maxOutputTokens: 10,
      tools: [tool({ inputSchema: schema, name: 'measure' }), tool({ inputSchema: schema, name: 'strict_measure', strict: true })],
    })
    await stream.cancel()

    expect(bodies[0].tools).toEqual([
      { input_schema: schema, name: 'measure' },
      { input_schema: schema, name: 'strict_measure', strict: true },
    ])
    expect(schema).toEqual({
      properties: {
        amount: { maximum: 10, minimum: 0, type: 'number' },
        data: { additionalProperties: { type: 'string' }, type: 'object' },
        list: { items: { type: 'string' }, maxItems: 3, minItems: 2, type: 'array' },
        optional: { type: 'string' },
      },
      required: ['amount'],
      type: 'object',
    })
  })

  it('sends explicit tool strict settings', async () => {
    const { bodies, fetch } = captureRequests('{"type":"message_stop"}')
    const model = messages({ baseURL: 'https://x/', fetch, model: 'm' })
    const stream = await model({
      input: 'hi',
      maxOutputTokens: 10,
      tools: [
        tool({ inputSchema: { type: 'object' }, name: 'default' }),
        tool({ inputSchema: { type: 'object' }, name: 'strict', strict: true }),
        tool({ execute: () => 'ok', inputSchema: { type: 'object' }, name: 'loose', strict: false }),
      ],
    })
    await stream.cancel()

    expect(bodies[0].tools).toEqual([
      { input_schema: { type: 'object' }, name: 'default' },
      { input_schema: { type: 'object' }, name: 'strict', strict: true },
      { input_schema: { type: 'object' }, name: 'loose', strict: false },
    ])
  })

  it('preserves an x-api-key supplied through headers', async () => {
    let requestHeaders: Headers | undefined
    const requestFetch = async (request: Request) => {
      requestHeaders = request.headers
      return new Response('data: {"type":"message_stop"}\n\n')
    }
    const model = messages({
      baseURL: 'https://x/',
      fetch: requestFetch,
      headers: { 'x-api-key': 'custom-key' },
      model: 'm',
    })

    const stream = await model({ input: 'hi', maxOutputTokens: 10 })
    await stream.cancel()

    expect(requestHeaders?.get('x-api-key')).toBe('custom-key')
  })
})
