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
      m1: rawModel('m1'),
      tts: rawModel('tts', { api: { speech: { base_url: 'https://api.example.com/v1/' } }, type: 'speech' }),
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
  it('fetches and normalizes the catalog with optional type and protocol filtering', async () => {
    const { fetch, requests } = respond(Response.json(catalog, { headers: { etag: '"v1"' } }))
    const result = await fetchCatalog({ fetch, protocols: ['chat'], types: ['chat'] })

    expect(requests[0].url).toBe(`${CATALOG_URL}?type=chat`)
    expect(requests[0].headers.has('if-none-match')).toBe(false)
    expect(result.notModified).toBe(false)
    if (result.notModified)
      return
    expect(result.etag).toBe('"v1"')
    expect(Object.keys(result.providers)).toEqual(['example'])
    expect(Object.keys(result.providers.example.models)).toEqual(['m1'])
    expect(result.providers.example.models.m1.description).toBe('About m1')
  })

  it('revalidates with ETag and returns notModified on 304', async () => {
    const { fetch, requests } = respond(new Response(null, { status: 304 }))
    const result = await fetchCatalog({ etag: '"v1"', fetch, url: 'https://mirror.example.com/api.json' })

    expect(result).toEqual({ notModified: true })
    expect(requests[0].url).toBe('https://mirror.example.com/api.json')
    expect(requests[0].headers.get('if-none-match')).toBe('"v1"')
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
