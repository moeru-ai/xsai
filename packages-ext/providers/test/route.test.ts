/* eslint-disable no-template-curly-in-string */
import type { Provider } from '../src'

import { describe, expect, it } from 'vitest'

import { resolveRoute } from '../src'

const openai: Provider<'gpt-5'> = {
  defaults: {
    chat: { baseURL: 'https://api.openai.com/v1/' },
    responses: { baseURL: 'https://api.openai.com/v1/' },
  },
  env: ['OPENAI_API_KEY'],
  id: 'openai',
  models: {
    'gpt-5': {
      id: 'gpt-5',
      name: 'GPT-5',
      routes: {
        chat: { baseURL: 'https://api.openai.com/v1/', protocol: 'chat' },
        responses: { baseURL: 'https://api.openai.com/v1/', path: 'responses/v2', protocol: 'responses' },
      },
      type: 'chat',
    },
  },
  name: 'OpenAI',
}

describe('resolveRoute', () => {
  it('picks the first matching protocol in caller order and falls back to defaults for unknown models', () => {
    const first = resolveRoute(openai, 'gpt-5', {
      apiKey: 'sk-test',
      protocols: ['messages', 'responses', 'chat'],
    })
    expect(first.protocol).toBe('responses')
    expect(first.options).toEqual({
      apiKey: 'sk-test',
      baseURL: 'https://api.openai.com/v1/',
      model: 'gpt-5',
      path: 'responses/v2',
    })

    const unknown = resolveRoute(openai, 'gpt-6-preview', {
      protocols: ['chat'],
    })
    expect(unknown.protocol).toBe('chat')
    expect(unknown.options).toEqual({
      baseURL: 'https://api.openai.com/v1/',
      model: 'gpt-6-preview',
    })
  })

  it('supports declarative auth, headers, query, and baseURL template variables', () => {
    const azure: Provider<'gpt-5'> = {
      env: ['AZURE_API_KEY'],
      id: 'azure',
      models: {
        'gpt-5': {
          id: 'gpt-5',
          name: 'GPT-5',
          routes: {
            responses: {
              auth: { header: 'api-key', prefix: '' },
              baseURL: 'https://${resource}.openai.azure.com/openai/v1/',
              headers: { 'x-opencode-session': '${session}' },
              protocol: 'responses',
              query: { 'api-version': '${apiVersion}' },
            },
          },
          type: 'chat',
        },
      },
      name: 'Azure',
    }

    const resolved = resolveRoute(azure, 'gpt-5', {
      apiKey: () => 'az-secret',
      headers: () => ({ 'X-Custom': '1' }),
      protocols: ['responses'],
      variables: { apiVersion: '2025-04-01-preview', resource: 'my-res', session: 'sess-1' },
    })

    expect(resolved.options).toEqual({
      baseURL: 'https://my-res.openai.azure.com/openai/v1/?api-version=2025-04-01-preview',
      headers: {
        'api-key': 'az-secret',
        'X-Custom': '1',
        'x-opencode-session': 'sess-1',
      },
      model: 'gpt-5',
    })
    expect(resolved.options.apiKey).toBeUndefined()
  })

  it('lets caller headers and baseURL override route defaults without clobbering existing query params', () => {
    const provider: Provider<'m1'> = {
      env: [],
      id: 'custom',
      models: {
        m1: {
          id: 'm1',
          name: 'M1',
          routes: {
            chat: {
              auth: { header: 'api-key', prefix: 'Key ' },
              baseURL: 'https://default.example.com/v1/',
              headers: { 'x-session': 'default-session' },
              path: 'custom/chat',
              protocol: 'chat',
              query: { version: '1' },
            },
          },
          type: 'chat',
        },
      },
      name: 'Custom',
    }

    const resolved = resolveRoute(provider, 'm1', {
      apiKey: 'secret',
      baseURL: 'https://proxy.example.com/v1/?version=2',
      headers: { 'API-Key': 'caller-key', 'x-session': 'caller-session' },
      protocols: ['chat'],
      transform: (opts, ctx) => ({
        ...opts,
        extraBody: { routedBy: `${ctx.provider.id}:${ctx.protocol}` },
      }),
    })

    expect(resolved.options).toEqual({
      baseURL: 'https://proxy.example.com/v1/?version=2',
      extraBody: { routedBy: 'custom:chat' },
      headers: {
        'API-Key': 'caller-key',
        'x-session': 'caller-session',
      },
      model: 'm1',
      path: 'custom/chat',
    })
  })

  it('throws clear errors when a variable or route is missing', () => {
    const templated: Provider<'m1'> = {
      env: [],
      id: 'workers-ai',
      models: {
        m1: {
          id: 'm1',
          name: 'M1',
          routes: {
            chat: { baseURL: 'https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/', protocol: 'chat' },
          },
          type: 'chat',
        },
      },
      name: 'Workers AI',
    }

    expect(() => resolveRoute(templated, 'm1', { protocols: ['chat'] }))
      .toThrow('Missing variable accountId for provider workers-ai')
    expect(() => resolveRoute(templated, 'm1', { protocols: ['responses', 'messages'] }))
      .toThrow('No responses or messages route for model m1 on provider workers-ai')
  })
})
