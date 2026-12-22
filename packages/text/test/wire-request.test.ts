import type { LanguageModel, TextEvent } from '../src'

import { describe, expect, it, vi } from 'vitest'

import { collect, streamText } from '../src'
import { wireRequest } from '../src/internal'

const options = { baseURL: 'https://example.com/v1', model: 'test-model' }
const requestOptions = { body: {}, path: 'chat/completions' }

describe('wireRequest', () => {
  it('propagates stream cancellation to the response body', async () => {
    const cancelBody = vi.fn()
    const body = new ReadableStream<Uint8Array>({ cancel: cancelBody })
    const stream = await wireRequest(
      requestOptions,
      { ...options, fetch: async () => new Response(body) },
      { input: 'hi' },
      new TransformStream<string, TextEvent>(),
    )

    const reason = new Error('stop')
    await stream.cancel(reason)
    await vi.waitFor(() => expect(cancelBody).toHaveBeenCalledWith(reason))
  })

  it('propagates loop cancellation through the model stream to the response body', async () => {
    const cancelBody = vi.fn()
    const requested = Promise.withResolvers<void>()
    const model: LanguageModel = async (modelOptions) => {
      const stream = await wireRequest(
        requestOptions,
        { ...options, fetch: async () => new Response(new ReadableStream<Uint8Array>({ cancel: cancelBody })) },
        modelOptions,
        new TransformStream<string, TextEvent>(),
      )
      requested.resolve()
      return stream
    }
    const reader = streamText(model, { input: 'hi' }).getReader()
    void reader.read()

    await requested.promise
    const reason = new Error('stop')
    await reader.cancel(reason)

    await vi.waitFor(() => expect(cancelBody).toHaveBeenCalledWith(reason))
  })

  it('sends the headers of the call through a custom fetch', async () => {
    let headers: Headers | undefined
    await wireRequest(
      requestOptions,
      {
        ...options,
        fetch: async (request) => {
          headers = request.headers
          return new Response('')
        },
        headers: { 'X-Model': 'model', 'X-Shared': 'model' },
      },
      { headers: { 'x-call': 'call', 'x-shared': 'call' }, input: 'hi' },
      new TransformStream<string, TextEvent>(),
    )

    expect(headers?.get('x-call')).toBe('call')
    expect(headers?.get('x-model')).toBe('model')
    expect(headers?.get('x-shared')).toBe('call')
  })

  it('rejects with a typed network error when fetch rejects', async () => {
    const cause = new TypeError('fetch failed')
    const request = wireRequest(
      requestOptions,
      { ...options, fetch: async () => { throw cause } },
      { input: 'hi' },
      new TransformStream<string, TextEvent>(),
    )

    await expect(request).rejects.toMatchObject({ cause, code: 'network-error' })
  })

  it('propagates the abort reason when the signal aborts the request', async () => {
    const reason = new DOMException('user aborted', 'AbortError')
    const signal = AbortSignal.abort(reason)
    const request = wireRequest(
      requestOptions,
      {
        ...options,
        fetch: async (request) => {
          throw request.signal.reason
        },
      },
      { input: 'hi', signal },
      new TransformStream<string, TextEvent>(),
    )

    await expect(request).rejects.toBe(reason)
  })

  it('rejects with an http error carrying the response headers on non-2xx', async () => {
    const request = wireRequest(
      requestOptions,
      {
        ...options,
        fetch: async () => new Response('{"error":{"message":"bad key"}}', {
          headers: { 'retry-after': '30', 'x-request-id': 'req_abc' },
          status: 401,
        }),
      },
      { input: 'hi' },
      new TransformStream<string, TextEvent>(),
    )

    const error = await request.catch((error: unknown) => error)

    expect(error).toMatchObject({
      body: '{"error":{"message":"bad key"}}',
      code: 'http-error',
      status: 401,
    })
    expect((error as { headers: Headers }).headers.get('x-request-id')).toBe('req_abc')
    expect((error as { headers: Headers }).headers.get('retry-after')).toBe('30')
  })

  it('rejects with a typed error when the response has no body', async () => {
    const request = wireRequest(
      requestOptions,
      { ...options, fetch: async () => new Response(null) },
      { input: 'hi' },
      new TransformStream<string, TextEvent>(),
    )

    await expect(request).rejects.toMatchObject({ code: 'invalid-response' })
  })

  it('aborts a buffered response stream and cancels the body when the signal aborts after fetch', async () => {
    const abort = new AbortController()
    const reason = new Error('stop reading')
    const cancelBody = vi.fn()
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      cancel: cancelBody,
      start: (controller) => {
        controller.enqueue(encoder.encode('data: {"ok":true}\n\n'))
      },
    })
    const stream = await wireRequest(
      requestOptions,
      { ...options, fetch: async () => new Response(body) },
      { input: 'hi', signal: abort.signal },
      new TransformStream<string, TextEvent>({
        transform: (_chunk, controller) => {
          controller.enqueue({ message: { content: 'done', role: 'assistant' }, status: 'completed', type: 'step.end' })
        },
      }),
    )

    abort.abort(reason)
    await expect(collect(stream)).rejects.toBe(reason)
    await vi.waitFor(() => expect(cancelBody).toHaveBeenCalledWith(reason))
  })

  it('does not complete a buffered response when the signal aborts right after fetch', async () => {
    const abort = new AbortController()
    const reason = new Error('stop buffered')
    const stream = await wireRequest(
      requestOptions,
      { ...options, fetch: async () => new Response('data: {"ok":true}\n\n') },
      { input: 'hi', signal: abort.signal },
      new TransformStream<string, TextEvent>({
        transform: (_chunk, controller) => {
          controller.enqueue({ message: { content: 'done', role: 'assistant' }, status: 'completed', type: 'step.end' })
        },
      }),
    )

    abort.abort(reason)
    await expect(collect(stream)).rejects.toBe(reason)
  })
})
