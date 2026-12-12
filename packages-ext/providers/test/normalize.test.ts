/* eslint-disable no-template-curly-in-string */
import { describe, expect, it } from 'vitest'

import { computeDefaults, normalizeCatalog, normalizeProtocol } from '../src'

const rawModel = (id: string, extra: Record<string, unknown> = {}) => ({
  api: Object.fromEntries([
    ['responses', { base_url: 'https://api.example.com/v1/' }],
    ['chat-completions', { base_url: 'https://api.example.com/v1/' }],
  ]),
  capabilities: { reasoning: { effort: ['low', 'high'], supported: true }, tools: { supported: true } },
  cost: { text: { input: { price: 1 }, output: { price: 2 } } },
  description: `About ${id}`,
  id,
  limit: { context: 128_000, output: 16_384 },
  modalities: { input: ['text', 'image/png'], output: ['text'] },
  name: id,
  type: 'chat',
  ...extra,
})

describe('normalizeProtocol', () => {
  it('maps known wire keys and converts unknown keys to camelCase', () => {
    expect(normalizeProtocol('chat-completions')).toBe('chat')
    expect(normalizeProtocol('images')).toBe('generations')
    expect(normalizeProtocol('interactions')).toBe('interactions')
    expect(normalizeProtocol('generate-content')).toBe('generateContent')
    expect(normalizeProtocol('bidi-generate-content')).toBe('bidiGenerateContent')
    expect(normalizeProtocol('bedrock_converse')).toBe('bedrockConverse')
  })
})

describe('normalizeCatalog', () => {
  it('normalizes wire keys, declarative route fields, default patches, and template variables', () => {
    const catalog = normalizeCatalog({
      azure: {
        doc: 'https://azure.example.com',
        env: ['AZURE_API_KEY', 'AZURE_RESOURCE'],
        id: 'azure',
        models: {
          'gpt-5': rawModel('gpt-5', {
            api: {
              'generate-content': { base_url: 'https://${resource}.openai.azure.com/openai/v1/' },
              'responses': {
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
      headers: { 'x-session': '${session}' },
      path: 'responses/custom',
      protocol: 'responses',
      query: { 'api-version': '${apiVersion}' },
      variables: ['resource', 'session', 'apiVersion'],
    })
    expect(catalog.azure.models['gpt-5'].routes.generateContent?.protocol).toBe('generateContent')
    expect(catalog.azure.models['gpt-5'].description).toBe('About gpt-5')
    expect(catalog.azure.models['gpt-5'].capabilities?.reasoning?.effort).toEqual(['low', 'high'])
    expect(catalog.azure.models['gpt-5'].cost?.text?.input?.price).toBe(1)
    // `responses` has a custom path so only `generateContent` becomes a default.
    expect(catalog.azure.defaults).toEqual({
      generateContent: {
        auth: { header: 'api-key', prefix: '' },
        baseURL: 'https://${resource}.openai.azure.com/openai/v1/',
        variables: ['resource'],
      },
    })
  })

  it('supports slim mode to strip description, capabilities, cost, and compatibility', () => {
    const catalog = normalizeCatalog({
      example: {
        env: ['EXAMPLE_API_KEY'],
        id: 'example',
        models: {
          m1: rawModel('m1', {
            api: {
              'chat-completions': {
                base_url: 'https://api.example.com/v1',
                capabilities: { tools: { strict: true } },
                compatibility: { reasoning_field: 'reasoning_content' },
              },
            },
          }),
        },
        name: 'Example',
      },
    }, { slim: true })

    const model = catalog.example.models.m1
    expect(model.description).toBeUndefined()
    expect(model.capabilities).toBeUndefined()
    expect(model.cost).toBeUndefined()
    expect(model.limit).toEqual({ context: 128_000, output: 16_384 })
    expect(model.modalities).toEqual({ input: ['text', 'image/png'], output: ['text'] })
    expect(model.routes.chat).toEqual({
      baseURL: 'https://api.example.com/v1',
      protocol: 'chat',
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

  it('computes defaults using most common route per protocol, ordered by native protocol frequency', () => {
    const models = {
      a: {
        id: 'a',
        name: 'A',
        routes: Object.fromEntries([
          ['responses', { baseURL: 'https://main.example.com/v1', protocol: 'responses' }],
          ['chat', { baseURL: 'https://main.example.com/v1', protocol: 'chat' }],
        ]),
        type: 'chat',
      },
      b: {
        id: 'b',
        name: 'B',
        routes: Object.fromEntries([
          ['responses', { baseURL: 'https://main.example.com/v1', protocol: 'responses' }],
          ['chat', { baseURL: 'https://main.example.com/v1', protocol: 'chat' }],
        ]),
        type: 'chat',
      },
      c: {
        id: 'c',
        name: 'C',
        routes: {
          chat: { baseURL: 'https://legacy.example.com/v1', protocol: 'chat' },
          responses: { baseURL: 'https://special.example.com/v1', protocol: 'responses' },
        },
        type: 'chat',
      },
    }

    const defaults = computeDefaults(models)
    expect(defaults).toEqual({
      chat: { baseURL: 'https://main.example.com/v1' },
      responses: { baseURL: 'https://main.example.com/v1' },
    })
    expect(Object.keys(defaults!)).toEqual(['responses', 'chat'])
  })
})
