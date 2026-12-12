import type { ModelsDevCacheEntry } from '../src'

import { HttpError, XSAIError } from '@xsai/shared'
import { describe, expect, it, vi } from 'vitest'

import { fetchModelsDev, MODELS_DEV_URL } from '../src'

const rawModel = (id: string, extra: Record<string, unknown> = {}) => ({
  api: { 'chat-completions': { base_url: 'https://api.example.com/v1/' } },
  description: `About ${id}`,
  id,
  name: id,
  type: 'chat',
  ...extra,
})

const catalog = {
  example: {
    doc: 'https://example.com',
    env: ['EXAMPLE_API_KEY'],
    id: 'example',
    models: {
      gemini: rawModel('gemini', {
        api: { 'generate-content': { base_url: 'https://gemini.example.com/v1/' } },
      }),
      m1: rawModel('m1'),
      tts: rawModel('tts', {
        api: { speech: { base_url: 'https://api.example.com/v1/' } },
        type: 'speech',
      }),
    },
    name: 'Example',
  },
}

const respond = (response: Response) => {
  const requests: Request[] = []
  const fetch = vi.fn(async (request: Request) => {
    requests.push(request)
    return response
  })
  return { fetch, requests }
}

describe('fetchModelsDev', () => {
  it('passes ?type= when types are specified and returns providers directly', async () => {
    const { fetch, requests } = respond(Response.json(catalog, { headers: { etag: '"v1"' } }))
    const providers = await fetchModelsDev({ fetch, protocols: ['chat', 'speech'], types: ['chat', 'speech'] })

    expect(requests[0].url).toBe(`${MODELS_DEV_URL}?type=chat%2Cspeech`)
    expect(requests[0].headers.has('if-none-match')).toBe(false)
    expect(Object.keys(providers)).toEqual(['example'])
    expect(Object.keys(providers.example.models)).toEqual(['m1', 'tts'])
    expect(providers.example.models.m1.description).toBe('About m1')
  })

  it('fetches without ?type= when types are omitted (supporting custom protocols)', async () => {
    const { fetch, requests } = respond(Response.json(catalog))
    const providers = await fetchModelsDev({ fetch, protocols: ['chat', 'generateContent'] })

    expect(requests[0].url).toBe(MODELS_DEV_URL)
    expect(Object.keys(providers.example.models)).toEqual(['gemini', 'm1'])
  })

  it('uses cache for ETag revalidation, 304 reuse, and persistence', async () => {
    let stored: ModelsDevCacheEntry | undefined
    const cache = {
      get: () => stored,
      set: (entry: ModelsDevCacheEntry) => { stored = entry },
    }

    const first = respond(Response.json(catalog, { headers: { etag: '"v1"' } }))
    const providers1 = await fetchModelsDev({ cache, fetch: first.fetch, protocols: ['chat'] })
    expect(stored?.etag).toBe('"v1"')
    expect(Object.keys(providers1.example.models)).toEqual(['m1'])

    const second = respond(new Response(null, { status: 304 }))
    const providers2 = await fetchModelsDev({
      cache,
      fetch: second.fetch,
      protocols: ['chat'],
      url: 'https://mirror.example.com/api.json',
    })
    expect(second.requests[0].url).toBe('https://mirror.example.com/api.json')
    expect(second.requests[0].headers.get('if-none-match')).toBe('"v1"')
    expect(providers2).toBe(providers1)
  })

  it('forwards AbortSignal and throws HttpError / XSAIError on HTTP or network errors', async () => {
    const abort = new AbortController()
    const { fetch, requests } = respond(new Response('unavailable', { status: 503 }))

    await expect(fetchModelsDev({ fetch, signal: abort.signal })).rejects.toSatisfy(
      (err: unknown) => HttpError.isInstance(err) && err.status === 503 && err.body === 'unavailable',
    )
    abort.abort()
    expect(requests[0].signal.aborted).toBe(true)

    const networkFail = vi.fn(async () => {
      throw new TypeError('socket closed')
    })
    await expect(fetchModelsDev({ fetch: networkFail })).rejects.toSatisfy(
      (err: unknown) => XSAIError.isInstance(err) && err.code === 'network-error',
    )

    const badJson = respond(new Response('{invalid', { status: 200 }))
    await expect(fetchModelsDev({ fetch: badJson.fetch })).rejects.toSatisfy(
      (err: unknown) => XSAIError.isInstance(err) && err.code === 'invalid-response' && err.cause instanceof SyntaxError,
    )

    const badShape = respond(Response.json(null))
    await expect(fetchModelsDev({ fetch: badShape.fetch })).rejects.toSatisfy(
      (err: unknown) => XSAIError.isInstance(err) && err.code === 'invalid-response',
    )
  })

  it('falls back to cached providers on network/HTTP errors when staleOnError is true', async () => {
    let stored: ModelsDevCacheEntry | undefined
    const cache = {
      get: () => stored,
      set: (entry: ModelsDevCacheEntry) => { stored = entry },
    }

    const first = respond(Response.json(catalog, { headers: { etag: '"v1"' } }))
    const initial = await fetchModelsDev({ cache, fetch: first.fetch, protocols: ['chat'] })

    const failing = respond(new Response('', { status: 503 }))
    const stale = await fetchModelsDev({ cache, fetch: failing.fetch, protocols: ['chat'], staleOnError: true })
    expect(stale).toBe(initial)

    const abort = new AbortController()
    abort.abort(new DOMException('Cancelled', 'AbortError'))
    const abortedFetch = vi.fn(async (req: Request) => {
      req.signal.throwIfAborted()
      return Response.json(catalog)
    })
    await expect(fetchModelsDev({
      cache,
      fetch: abortedFetch,
      protocols: ['chat'],
      signal: abort.signal,
      staleOnError: true,
    })).rejects.toThrow('Cancelled')
  })
})
