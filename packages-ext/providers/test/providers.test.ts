import type { CatalogCacheEntry, HttpOptions } from '../src'

import { describe, expect, expectTypeOf, it, vi } from 'vitest'

import { createProviders, defineProvider } from '../src'

interface FakeImageModel { kind: 'image', options: HttpOptions }
interface FakeLanguageModel { kind: 'language', options: HttpOptions, wire: string }

const makeLanguage = (wire: string) =>
  (options: HttpOptions): FakeLanguageModel => ({ kind: 'language', options, wire })

const makeImage = (options: HttpOptions): FakeImageModel => ({ kind: 'image', options })

const rawCatalog = {
  google: {
    env: ['GEMINI_API_KEY'],
    id: 'google',
    models: {
      'gemini-3': {
        api: {
          'generate-content': { base_url: 'https://generativelanguage.googleapis.com/v1beta' },
          'interactions': { base_url: 'https://generativelanguage.googleapis.com/v1beta' },
        },
        id: 'gemini-3',
        name: 'Gemini 3',
        type: 'chat',
      },
    },
    name: 'Google',
  },
  openai: {
    env: ['OPENAI_API_KEY'],
    id: 'openai',
    models: {
      'gpt-5': {
        api: Object.fromEntries([
          ['responses', { base_url: 'https://api.openai.com/v1' }],
          ['chat-completions', { base_url: 'https://api.openai.com/v1' }],
        ]),
        id: 'gpt-5',
        name: 'GPT-5',
        type: 'chat',
      },
      'gpt-image-1': {
        api: {
          images: { base_url: 'https://api.openai.com/v1' },
        },
        id: 'gpt-image-1',
        name: 'GPT Image 1',
        type: 'image',
      },
      'tts-1': {
        api: {
          speech: { base_url: 'https://api.openai.com/v1' },
        },
        id: 'tts-1',
        name: 'TTS 1',
        type: 'speech',
      },
    },
    name: 'OpenAI',
  },
}

describe('createProviders', () => {
  it('supports static/custom providers, custom protocols, and multi-task model creation', async () => {
    const ollama = defineProvider({
      baseURL: 'http://localhost:11434/v1',
      id: 'ollama',
      name: 'Ollama',
    })

    const fetch = vi.fn(async () => Response.json(rawCatalog, { headers: { etag: '"v1"' } }))
    const registry = createProviders({
      protocols: {
        chat: makeLanguage('chat'),
        generations: makeImage,
        interactions: makeLanguage('interactions'),
        responses: makeLanguage('responses'),
      },
      providers: [ollama],
    })

    // Before refresh, custom provider is already available synchronously.
    expect(registry.list().map(p => p.id)).toEqual(['ollama'])
    expect(registry.model('ollama', 'llama3', { protocol: 'chat' })).toEqual({
      kind: 'language',
      options: { baseURL: 'http://localhost:11434/v1', model: 'llama3' },
      wire: 'chat',
    })

    // Refresh fetches models.dev, filters to registered protocols, and preserves custom providers.
    expect(await registry.refresh({ fetch })).toBe(true)
    expect(registry.list().map(p => p.id)).toEqual(['google', 'ollama', 'openai'])
    // `tts-1` is dropped because `speech` is not registered; `interactions` is kept.
    expect(registry.models('openai').map(m => m.id)).toEqual(['gpt-5', 'gpt-image-1'])
    expect(registry.models('google').map(m => m.id)).toEqual(['gemini-3'])

    const gemini = registry.model('google', 'gemini-3', { apiKey: 'g-key' })
    expect(gemini).toMatchObject({ kind: 'language', wire: 'interactions' })

    const img = registry.model('openai', 'gpt-image-1', { apiKey: 'o-key', protocol: 'generations' })
    expectTypeOf(img).toEqualTypeOf<FakeImageModel>()
    expect(img.options).toEqual({ apiKey: 'o-key', baseURL: 'https://api.openai.com/v1', model: 'gpt-image-1' })
  })

  it('hydrates synchronously from cache, revalidates with ETag, and preserves existing data when refresh fails', async () => {
    let stored: CatalogCacheEntry | undefined = {
      etag: '"cached-v1"',
      providers: {
        openai: defineProvider({ baseURL: 'https://cached.openai.com/v1', id: 'openai', protocol: 'responses' }),
      },
    }

    let mode: '304' | 'fail' | 'update' = '304'
    const requests: Request[] = []
    const fetch = vi.fn(async (request: Request) => {
      requests.push(request)
      if (mode === '304')
        return new Response(null, { status: 304 })
      if (mode === 'fail')
        return new Response('', { status: 503 })
      return Response.json(rawCatalog, { headers: { etag: '"v2"' } })
    })

    const registry = createProviders({
      cache: {
        get: () => stored,
        set: (entry) => { stored = entry },
      },
      fetch,
      protocols: {
        chat: makeLanguage('chat'),
        responses: makeLanguage('responses'),
      },
      slim: true,
    })

    // Synchronously hydrated from cache on creation.
    expect(registry.get('openai')?.defaults?.responses?.baseURL).toBe('https://cached.openai.com/v1')

    // 304 keeps cached data and returns false.
    expect(await registry.refresh()).toBe(false)
    expect(requests[0].headers.get('if-none-match')).toBe('"cached-v1"')
    expect(registry.get('openai')?.defaults?.responses?.baseURL).toBe('https://cached.openai.com/v1')

    // Network/HTTP failure throws while keeping existing in-memory data intact.
    mode = 'fail'
    await expect(registry.refresh()).rejects.toThrow('HTTP 503')
    expect(registry.get('openai')?.defaults?.responses?.baseURL).toBe('https://cached.openai.com/v1')

    // Successful refresh updates memory and persists to cache.
    mode = 'update'
    expect(await registry.refresh({ force: true })).toBe(true)
    expect(requests[2].headers.has('if-none-match')).toBe(false)
    expect(stored?.etag).toBe('"v2"')
    expect(registry.get('openai')?.defaults?.responses?.baseURL).toBe('https://api.openai.com/v1')
  })

  it('supports async cache.load() without network requests and set()/delete()', async () => {
    const cache = {
      get: async (): Promise<CatalogCacheEntry> => ({
        etag: '"async-v1"',
        providers: {
          openai: defineProvider({ baseURL: 'https://api.openai.com/v1', id: 'openai', protocol: 'chat' }),
        },
      }),
      set: async () => {},
    }

    const fetch = vi.fn(async () => new Response('', { status: 500 }))
    const registry = createProviders({
      cache,
      fetch,
      protocols: { chat: makeLanguage('chat') },
    })

    expect(registry.list()).toEqual([])
    expect(await registry.load()).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    expect(registry.list().map(p => p.id)).toEqual(['openai'])

    registry.set(defineProvider({ baseURL: 'http://localhost:8080/v1', id: 'local' }))
    expect(registry.list().map(p => p.id)).toEqual(['local', 'openai'])
    expect(registry.delete('local')).toBe(true)
    expect(registry.get('local')).toBeUndefined()
  })
})
