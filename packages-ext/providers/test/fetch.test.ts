import type { CatalogCacheEntry } from '../src'

import { describe, expect, it, vi } from 'vitest'

import { CATALOG_URL, fetchCatalog } from '../src'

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
      bad: rawModel('bad', { limit: 'none' }),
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

describe('fetchCatalog', () => {
  it('infers ?type= from known protocols and returns providers directly', async () => {
    const { fetch, requests } = respond(Response.json(catalog, { headers: { etag: '"v1"' } }))
    const providers = await fetchCatalog({ fetch, protocols: ['chat', 'speech'] })

    expect(requests[0].url).toBe(`${CATALOG_URL}?type=chat%2Cspeech`)
    expect(requests[0].headers.has('if-none-match')).toBe(false)
    expect(Object.keys(providers)).toEqual(['example'])
    expect(Object.keys(providers.example.models)).toEqual(['m1', 'tts'])
    expect(providers.example.models.m1.description).toBe('About m1')
  })

  it('skips ?type= query filtering when custom/unknown protocols are requested', async () => {
    const { fetch, requests } = respond(Response.json(catalog))
    const providers = await fetchCatalog({ fetch, protocols: ['chat', 'generateContent'] })

    expect(requests[0].url).toBe(CATALOG_URL)
    expect(Object.keys(providers.example.models)).toEqual(['gemini', 'm1'])
  })

  it('uses cache for ETag revalidation, 304 reuse, and persistence', async () => {
    let stored: CatalogCacheEntry | undefined
    const cache = {
      get: () => stored,
      set: (entry: CatalogCacheEntry) => { stored = entry },
    }

    const first = respond(Response.json(catalog, { headers: { etag: '"v1"' } }))
    const providers1 = await fetchCatalog({ cache, fetch: first.fetch, protocols: ['chat'] })
    expect(stored?.etag).toBe('"v1"')
    expect(Object.keys(providers1.example.models)).toEqual(['m1'])

    const second = respond(new Response(null, { status: 304 }))
    const providers2 = await fetchCatalog({
      cache,
      fetch: second.fetch,
      protocols: ['chat'],
      url: 'https://mirror.example.com/api.json',
    })
    expect(second.requests[0].url).toBe('https://mirror.example.com/api.json')
    expect(second.requests[0].headers.get('if-none-match')).toBe('"v1"')
    expect(providers2).toBe(providers1)
  })

  it('forwards AbortSignal and throws on HTTP or catalog errors', async () => {
    const abort = new AbortController()
    const { fetch, requests } = respond(new Response('', { status: 503 }))

    await expect(fetchCatalog({ fetch, signal: abort.signal })).rejects.toThrow('HTTP 503')
    abort.abort()
    expect(requests[0].signal.aborted).toBe(true)

    await expect(fetchCatalog({ fetch: respond(Response.json([])).fetch })).rejects.toThrow('catalog: expected an object')
    await expect(fetchCatalog({ fetch: respond(Response.json({ bad: {} })).fetch })).rejects.toThrow('catalog: no valid provider')
  })
})
