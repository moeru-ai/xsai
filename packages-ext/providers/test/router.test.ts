import type { HttpOptions, Provider } from '../src'

import { describe, expect, it } from 'vitest'

import { createRouter } from '../src'

const openrouter: Provider<'anthropic/claude-4' | 'google/gemini-3' | 'openai/gpt-5'> = {
  defaults: {
    chat: { baseURL: 'https://openrouter.ai/api/v1/' },
  },
  env: ['OPENROUTER_API_KEY'],
  id: 'openrouter',
  models: {
    'anthropic/claude-4': {
      id: 'anthropic/claude-4',
      name: 'Claude 4',
      routes: {
        chat: { baseURL: 'https://openrouter.ai/api/v1/', protocol: 'chat' },
        messages: { baseURL: 'https://openrouter.ai/api/', protocol: 'messages' },
      },
      type: 'chat',
    },
    'google/gemini-3': {
      id: 'google/gemini-3',
      name: 'Gemini 3',
      routes: {
        interactions: { baseURL: 'https://generativelanguage.googleapis.com/v1/', protocol: 'interactions' },
      },
      type: 'chat',
    },
    'openai/gpt-5': {
      id: 'openai/gpt-5',
      name: 'GPT-5',
      routes: {
        chat: { baseURL: 'https://openrouter.ai/api/v1/', protocol: 'chat' },
        responses: { baseURL: 'https://openrouter.ai/api/v1/', protocol: 'responses' },
      },
      type: 'chat',
    },
  },
  name: 'OpenRouter',
}

const makeAdapter = <TKind extends string>(kind: TKind) =>
  (options: HttpOptions) => ({ kind, options })

describe('createRouter', () => {
  it('routes to caller-injected adapters in protocol order, including future protocols like interactions', () => {
    const router = createRouter(openrouter, {
      adapters: {
        chat: makeAdapter('chat'),
        interactions: makeAdapter('interactions'),
        messages: makeAdapter('messages'),
        responses: makeAdapter('responses'),
      },
      apiKey: 'or-key',
      protocols: ['responses', 'messages', 'interactions', 'chat'],
    })

    expect(router('openai/gpt-5')).toEqual({
      kind: 'responses',
      options: { apiKey: 'or-key', baseURL: 'https://openrouter.ai/api/v1/', model: 'openai/gpt-5' },
    })
    expect(router('anthropic/claude-4')).toEqual({
      kind: 'messages',
      options: { apiKey: 'or-key', baseURL: 'https://openrouter.ai/api/', model: 'anthropic/claude-4' },
    })
    expect(router('google/gemini-3')).toEqual({
      kind: 'interactions',
      options: { apiKey: 'or-key', baseURL: 'https://generativelanguage.googleapis.com/v1/', model: 'google/gemini-3' },
    })
  })

  it('supports per-call protocol override, dynamic headers, extraBody merging, and resolve()', () => {
    let seq = 0
    const router = createRouter(openrouter, {
      adapters: {
        chat: makeAdapter('chat'),
        responses: makeAdapter('responses'),
      },
      apiKey: 'or-key',
      extraBody: { provider: { sort: 'throughput' } },
      headers: () => ({ 'X-Seq': String(++seq) }),
      protocols: ['responses', 'chat'],
    })

    const forced = router('openai/gpt-5', {
      extraBody: { reasoning: { effort: 'high' } },
      headers: { 'HTTP-Referer': 'https://airi.moeru.ai' },
      protocol: 'chat',
    })
    expect(forced).toEqual({
      kind: 'chat',
      options: {
        apiKey: 'or-key',
        baseURL: 'https://openrouter.ai/api/v1/',
        extraBody: { provider: { sort: 'throughput' }, reasoning: { effort: 'high' } },
        headers: { 'HTTP-Referer': 'https://airi.moeru.ai', 'X-Seq': '1' },
        model: 'openai/gpt-5',
      },
    })

    const inspected = router.resolve('openai/gpt-5')
    expect(inspected.protocol).toBe('responses')
    expect(inspected.options.headers).toEqual({ 'X-Seq': '2' })
  })

  it('throws when a protocol has no registered adapter', () => {
    const router = createRouter(openrouter, {
      adapters: { chat: makeAdapter('chat') },
    })

    expect(() => router('google/gemini-3'))
      .toThrow('No chat route for model google/gemini-3 on provider openrouter')
  })
})
