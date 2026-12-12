/* eslint-disable no-template-curly-in-string */
import type { Provider } from '../src'

import { requestURL } from '@xsai/shared'
import { describe, expect, it } from 'vitest'

import { resolveRoute } from '../src'

const gateway: Provider<{ text: 'claude-4' | 'gpt-5' }> = {
  defaults: Object.fromEntries([
    ['responses', { baseURL: 'https://gw.example.com/openai/v1/' }],
    ['messages', { baseURL: 'https://gw.example.com/anthropic/v1/' }],
    ['chat', { baseURL: 'https://gw.example.com/openai/v1/' }],
  ]),
  env: ['GW_API_KEY'],
  id: 'gateway',
  models: {
    'claude-4': {
      id: 'claude-4',
      name: 'Claude 4',
      routes: Object.fromEntries([
        ['messages', { baseURL: 'https://gw.example.com/anthropic/v1/', protocol: 'messages' }],
        ['chat', { baseURL: 'https://gw.example.com/openai/v1/', protocol: 'chat' }],
      ]),
      type: 'chat',
    },
    'gpt-5': {
      id: 'gpt-5',
      name: 'GPT-5',
      routes: Object.fromEntries([
        ['responses', { baseURL: 'https://gw.example.com/openai/v1/', path: 'responses/v2', protocol: 'responses' }],
        ['chat', { baseURL: 'https://gw.example.com/openai/v1/', protocol: 'chat' }],
      ]),
      type: 'chat',
    },
  },
  name: 'Gateway',
}

describe('resolveRoute', () => {
  it('prefers model-native protocol order and falls back to defaults for unknown models', () => {
    const claude = resolveRoute(gateway, 'claude-4', {
      apiKey: 'sk-test',
      protocols: ['chat', 'messages', 'responses'],
    })
    expect(claude.protocol).toBe('messages')
    expect(claude.options).toEqual({
      apiKey: 'sk-test',
      baseURL: 'https://gw.example.com/anthropic/v1/',
      model: 'claude-4',
    })

    const gpt = resolveRoute(gateway, 'gpt-5', {
      apiKey: 'sk-test',
      protocols: ['chat', 'messages', 'responses'],
    })
    expect(gpt.protocol).toBe('responses')
    expect(gpt.options).toEqual({
      apiKey: 'sk-test',
      baseURL: 'https://gw.example.com/openai/v1/',
      model: 'gpt-5',
      path: 'responses/v2',
    })

    const forced = resolveRoute(gateway, 'gpt-5', {
      apiKey: 'sk-test',
      protocols: 'chat',
    })
    expect(forced.protocol).toBe('chat')

    expect(() => resolveRoute(gateway, 'claude-4', { protocols: ['responses'] }))
      .toThrow('No responses route for model claude-4 on provider gateway')
    expect(resolveRoute(gateway, 'claude-4', {
      baseURL: 'https://custom.example.com/v1/',
      protocols: ['responses'],
    }).options).toEqual({
      baseURL: 'https://custom.example.com/v1/',
      model: 'claude-4',
    })

    const unknown = resolveRoute(gateway, 'gpt-6-preview', {
      protocols: ['chat', 'responses'],
    })
    expect(unknown.protocol).toBe('responses')
    expect(unknown.options).toEqual({
      baseURL: 'https://gw.example.com/openai/v1/',
      model: 'gpt-6-preview',
    })
  })

  it('supports declarative auth, headers, query, and baseURL template variables', () => {
    const azure: Provider<{ text: 'gpt-5' }> = {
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
    expect(requestURL(resolved.options.path ?? 'responses', resolved.options.baseURL).toString())
      .toBe('https://my-res.openai.azure.com/openai/v1/responses?api-version=2025-04-01-preview')
  })

  it('strips leading slashes on route.path so requestURL preserves baseURL path prefixes', () => {
    const volcengine: Provider<{ embed: 'doubao-embedding' }> = {
      env: ['VOLCENGINE_API_KEY'],
      id: 'volcengine',
      models: {
        'doubao-embedding': {
          id: 'doubao-embedding',
          name: 'Doubao Embedding',
          routes: {
            embeddings: {
              baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
              path: '/embeddings/multimodal',
              protocol: 'embeddings',
            },
          },
          type: 'embedding',
        },
      },
      name: 'Volcengine',
    }

    const resolved = resolveRoute(volcengine, 'doubao-embedding', { protocols: ['embeddings'] })
    expect(resolved.options.path).toBe('embeddings/multimodal')
    expect(requestURL(resolved.options.path ?? 'embeddings', resolved.options.baseURL).toString())
      .toBe('https://ark.cn-beijing.volces.com/api/v3/embeddings/multimodal')
  })

  it('lets caller headers and baseURL override route defaults without clobbering existing query params', () => {
    const provider: Provider<{ text: 'm1' }> = {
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
    })

    expect(resolved.options).toEqual({
      baseURL: 'https://proxy.example.com/v1/?version=2',
      headers: {
        'API-Key': 'caller-key',
        'x-session': 'caller-session',
      },
      model: 'm1',
      path: 'custom/chat',
    })
  })

  it('throws clear errors when a variable or route is missing', () => {
    const templated: Provider<{ text: 'm1' }> = {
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

  it('skips route header interpolation when caller already supplies that header and supports per-protocol baseURL', () => {
    const opencode: Provider<{ text: 'claude-4' }> = {
      env: ['OPENCODE_API_KEY'],
      id: 'opencode-go',
      models: {
        'claude-4': {
          id: 'claude-4',
          name: 'Claude 4',
          routes: {
            messages: {
              baseURL: 'https://opencode.ai/inference/go/anthropic/v1/',
              headers: { 'x-opencode-session': '${session}' },
              protocol: 'messages',
            },
          },
          type: 'chat',
        },
      },
      name: 'OpenCode Go',
    }

    const resolved = resolveRoute(opencode, 'claude-4', {
      apiKey: 'oc-key',
      baseURL: {
        chat: 'https://proxy.example.com/openai/v1/',
        messages: 'https://proxy.example.com/anthropic/v1/',
      },
      headers: { 'X-OpenCode-Session': 'caller-session-id' },
      protocols: ['messages'],
    })

    expect(resolved.options).toEqual({
      apiKey: 'oc-key',
      baseURL: 'https://proxy.example.com/anthropic/v1/',
      headers: { 'X-OpenCode-Session': 'caller-session-id' },
      model: 'claude-4',
    })
  })
})
