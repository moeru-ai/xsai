/* eslint-disable no-template-curly-in-string */
import { describe, expect, it } from 'vitest'

import { computeDefaults, normalizeCatalog } from '../src'

const rawModel = (id: string, extra: Record<string, unknown> = {}) => ({
  api: {
    'chat-completions': { base_url: 'https://api.example.com/v1/' },
    'responses': { base_url: 'https://api.example.com/v1/' },
  },
  capabilities: { reasoning: { supported: true }, tools: { supported: true } },
  cost: { text: { input: { price: 1 }, output: { price: 2 } } },
  description: `About ${id}`,
  id,
  limit: { context: 128_000, output: 16_384 },
  modalities: { input: ['text'], output: ['text'] },
  name: id,
  type: 'chat',
  ...extra,
})

describe('normalizeCatalog', () => {
  it('normalizes wire keys, declarative route fields, and template variables', () => {
    const catalog = normalizeCatalog({
      azure: {
        doc: 'https://azure.example.com',
        env: ['AZURE_API_KEY', 'AZURE_RESOURCE'],
        id: 'azure',
        models: {
          'gpt-5': rawModel('gpt-5', {
            api: {
              interactions: { base_url: 'https://${resource}.openai.azure.com/openai/v1/' },
              responses: {
                auth: { header: 'api-key', prefix: '' },
                base_url: 'https://${resource}.openai.azure.com/openai/v1/',
                headers: { 'x-session': '${session}' },
                path: '/responses/custom',
                query: { 'api-version': '${apiVersion}' },
              },
            },
          }),
        },
        name: 'Azure',
      },
    })

    const route = catalog.azure.models['gpt-5'].routes.responses
    expect(route).toEqual({
      auth: { header: 'api-key', prefix: '' },
      baseURL: 'https://${resource}.openai.azure.com/openai/v1/',
      capabilities: undefined,
      compatibility: undefined,
      headers: { 'x-session': '${session}' },
      path: 'responses/custom',
      protocol: 'responses',
      query: { 'api-version': '${apiVersion}' },
      variables: ['resource', 'session', 'apiVersion'],
    })
    expect(catalog.azure.models['gpt-5'].routes.interactions?.protocol).toBe('interactions')
    expect(catalog.azure.models['gpt-5'].description).toBe('About gpt-5')
    // `responses` has a custom path so only `interactions` becomes a default.
    expect(catalog.azure.defaults).toEqual({
      interactions: {
        baseURL: 'https://${resource}.openai.azure.com/openai/v1/',
        variables: ['resource'],
      },
    })
  })

  it('filters by protocols and types and drops empty models and providers', () => {
    const raw = {
      openai: {
        env: ['OPENAI_API_KEY'],
        id: 'openai',
        models: {
          'gpt-5': rawModel('gpt-5'),
          'tts-1': rawModel('tts-1', {
            api: { speech: { base_url: 'https://api.openai.com/v1/' } },
            type: 'speech',
          }),
        },
        name: 'OpenAI',
      },
      speechOnly: {
        env: [],
        id: 'speechOnly',
        models: {
          'tts-1': rawModel('tts-1', {
            api: { speech: { base_url: 'https://speech.example.com/v1/' } },
            type: 'speech',
          }),
        },
        name: 'Speech Only',
      },
    }

    const filtered = normalizeCatalog(raw, {
      description: false,
      protocols: ['responses'],
      types: ['chat'],
    })

    expect(Object.keys(filtered)).toEqual(['openai'])
    expect(Object.keys(filtered.openai.models)).toEqual(['gpt-5'])
    expect(Object.keys(filtered.openai.models['gpt-5'].routes)).toEqual(['responses'])
    expect(filtered.openai.models['gpt-5'].description).toBeUndefined()
  })

  it('returns an empty object when filtering drops all providers, but throws on invalid catalogs', () => {
    const raw = {
      example: {
        env: [],
        id: 'example',
        models: { m1: rawModel('m1') },
        name: 'Example',
      },
    }

    expect(normalizeCatalog(raw, { protocols: ['speech'] })).toEqual({})
    expect(() => normalizeCatalog([])).toThrow('catalog: expected an object')
    expect(() => normalizeCatalog({ bad: {} })).toThrow('catalog: no valid provider')
  })

  it('skips invalid entries by default and throws when strict is true', () => {
    const raw = {
      example: {
        env: [],
        id: 'example',
        models: {
          bad: rawModel('bad', { limit: 'invalid' }),
          good: rawModel('good'),
        },
        name: 'Example',
      },
    }

    const result = normalizeCatalog(raw)
    expect(Object.keys(result.example.models)).toEqual(['good'])
    expect(() => normalizeCatalog(raw, { strict: true })).toThrow('example.models.bad.limit: expected an object')
  })

  it('computes defaults only when all models agree on a protocol route', () => {
    const models = {
      a: {
        id: 'a',
        name: 'A',
        routes: {
          chat: { baseURL: 'https://a.example.com/v1/', protocol: 'chat' },
          responses: { baseURL: 'https://shared.example.com/v1/', protocol: 'responses' },
        },
        type: 'chat',
      },
      b: {
        id: 'b',
        name: 'B',
        routes: {
          chat: { baseURL: 'https://b.example.com/v1/', protocol: 'chat' },
          responses: { baseURL: 'https://shared.example.com/v1/', protocol: 'responses' },
        },
        type: 'chat',
      },
    }

    expect(computeDefaults(models)).toEqual({
      responses: { baseURL: 'https://shared.example.com/v1/' },
    })
  })
})
