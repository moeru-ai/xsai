/* eslint-disable no-template-curly-in-string */
import type { HttpOptions, Provider } from '../src'

import { describe, expect, expectTypeOf, it } from 'vitest'

import { createProvider, defineProvider } from '../src'

interface FakeEmbeddingModel { kind: 'embedding', options: HttpOptions }
interface FakeLanguageModel { kind: 'language', options: HttpOptions, wire: string }
interface FakeSpeechModel { kind: 'speech', options: HttpOptions }

const makeLanguage = (wire: string) =>
  (options: HttpOptions): FakeLanguageModel => ({ kind: 'language', options, wire })

const makeSpeech = (options: HttpOptions): FakeSpeechModel => ({ kind: 'speech', options })
const makeEmbedding = (options: HttpOptions): FakeEmbeddingModel => ({ kind: 'embedding', options })

const multiTaskProvider: Provider<'claude-4' | 'embed-1' | 'gemini-3' | 'gpt-5' | 'tts-1'> = {
  defaults: {
    chat: { baseURL: 'https://gw.example.com/v1/' },
  },
  env: ['GW_API_KEY'],
  id: 'gateway',
  models: {
    'claude-4': {
      id: 'claude-4',
      name: 'Claude 4',
      routes: Object.fromEntries([
        ['messages', { baseURL: 'https://gw.example.com/anthropic/v1/', protocol: 'messages' }],
        ['chat', { baseURL: 'https://gw.example.com/v1/', protocol: 'chat' }],
      ]),
      type: 'chat',
    },
    'embed-1': {
      id: 'embed-1',
      name: 'Embed 1',
      routes: {
        embeddings: { baseURL: 'https://gw.example.com/v1/', protocol: 'embeddings' },
      },
      type: 'embedding',
    },
    'gemini-3': {
      id: 'gemini-3',
      name: 'Gemini 3',
      routes: {
        interactions: { baseURL: 'https://generativelanguage.googleapis.com/v1/', protocol: 'interactions' },
      },
      type: 'chat',
    },
    'gpt-5': {
      id: 'gpt-5',
      name: 'GPT-5',
      routes: Object.fromEntries([
        ['responses', { baseURL: 'https://gw.example.com/v1/', protocol: 'responses' }],
        ['chat', { baseURL: 'https://gw.example.com/v1/', protocol: 'chat' }],
      ]),
      type: 'chat',
    },
    'tts-1': {
      id: 'tts-1',
      name: 'TTS 1',
      routes: {
        speech: { baseURL: 'https://gw.example.com/v1/', protocol: 'speech' },
      },
      type: 'speech',
    },
  },
  name: 'Gateway',
}

describe('defineProvider', () => {
  it('creates single-route and multi-route custom providers with extracted template variables', () => {
    const ollama = defineProvider({
      baseURL: 'http://localhost:11434/v1',
      id: 'ollama',
      name: 'Ollama',
    })
    expect(ollama).toEqual({
      defaults: {
        chat: { baseURL: 'http://localhost:11434/v1' },
      },
      env: [],
      id: 'ollama',
      models: {},
      name: 'Ollama',
    })

    const custom = defineProvider({
      env: ['CUSTOM_KEY'],
      id: 'custom-gw',
      routes: {
        chat: 'https://${tenant}.example.com/v1',
        speech: {
          auth: { header: 'x-api-key' },
          baseURL: 'https://${tenant}.example.com/audio',
          headers: { 'x-session': '${session}' },
          path: '/v1/speech',
        },
      },
    })
    expect(custom.defaults).toEqual({
      chat: {
        baseURL: 'https://${tenant}.example.com/v1',
        variables: ['tenant'],
      },
      speech: {
        auth: { header: 'x-api-key' },
        baseURL: 'https://${tenant}.example.com/audio',
        headers: { 'x-session': '${session}' },
        path: 'v1/speech',
        variables: ['tenant', 'session'],
      },
    })
  })
})

describe('createProvider', () => {
  it('filters models to supported protocols, prefers native order, and narrows return types across tasks', () => {
    const client = createProvider(multiTaskProvider, {
      apiKey: 'gw-key',
      protocols: {
        chat: makeLanguage('chat'),
        embeddings: makeEmbedding,
        interactions: makeLanguage('interactions'),
        messages: makeLanguage('messages'),
        responses: makeLanguage('responses'),
        speech: makeSpeech,
      },
    })

    expect(client.models().map(m => m.id)).toEqual(['claude-4', 'embed-1', 'gemini-3', 'gpt-5', 'tts-1'])

    const llm = client('claude-4')
    expect(llm).toMatchObject({ kind: 'language', wire: 'messages' })

    const customWire = client('gemini-3', { protocol: 'interactions' })
    expectTypeOf(customWire).toEqualTypeOf<FakeLanguageModel>()
    expect(customWire.wire).toBe('interactions')

    const tts = client('tts-1', { protocol: 'speech' })
    expectTypeOf(tts).toEqualTypeOf<FakeSpeechModel>()
    expect(tts.kind).toBe('speech')

    const emb = client('embed-1', { protocol: 'embeddings' })
    expectTypeOf(emb).toEqualTypeOf<FakeEmbeddingModel>()
    expect(emb.kind).toBe('embedding')
  })

  it('drops unsupported models and supports per-call overrides and resolve()', () => {
    let seq = 0
    const client = createProvider(multiTaskProvider, {
      apiKey: 'gw-key',
      extraBody: { sort: 'throughput' },
      headers: () => ({ 'X-Seq': String(++seq) }),
      protocols: {
        chat: makeLanguage('chat'),
        responses: makeLanguage('responses'),
      },
    })

    // `embed-1`, `gemini-3`, `tts-1` have no chat/responses routes and are filtered out.
    expect(client.models().map(m => m.id)).toEqual(['claude-4', 'gpt-5'])

    const forced = client('gpt-5', {
      extraBody: { reasoning: { effort: 'high' } },
      headers: { 'HTTP-Referer': 'https://airi.moeru.ai' },
      protocol: 'chat',
    })
    expectTypeOf(forced).toEqualTypeOf<FakeLanguageModel>()
    expect(forced).toEqual({
      kind: 'language',
      options: {
        apiKey: 'gw-key',
        baseURL: 'https://gw.example.com/v1/',
        extraBody: { reasoning: { effort: 'high' }, sort: 'throughput' },
        headers: { 'HTTP-Referer': 'https://airi.moeru.ai', 'X-Seq': '1' },
        model: 'gpt-5',
      },
      wire: 'chat',
    })

    const inspected = client.resolve('gpt-5')
    expect(inspected.protocol).toBe('responses')
    expect(inspected.options.headers).toEqual({ 'X-Seq': '2' })
  })
})
