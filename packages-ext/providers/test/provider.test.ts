/* eslint-disable no-template-curly-in-string */
import type { HttpOptions, Provider } from '../src/core'

import { describe, expect, expectTypeOf, it } from 'vitest'

import { createProvider } from '../src/core'

interface FakeCatalog { kind: 'catalog', options: Omit<HttpOptions, 'extraBody' | 'model' | 'path'> }
interface FakeEmbeddingModel { kind: 'embedding', options: HttpOptions }
interface FakeLanguageModel { kind: 'language', options: HttpOptions, protocol: string }
interface FakeSpeechModel { kind: 'speech', options: HttpOptions }

const makeLanguage = (protocol: string) =>
  (options: HttpOptions): FakeLanguageModel => ({ kind: 'language', options, protocol })

const makeSpeech = (options: HttpOptions): FakeSpeechModel => ({ kind: 'speech', options })
const makeEmbedding = (options: HttpOptions): FakeEmbeddingModel => ({ kind: 'embedding', options })
const makeCatalog = (options: Omit<HttpOptions, 'extraBody' | 'model' | 'path'>): FakeCatalog => ({ kind: 'catalog', options })

const gateway: Provider<{
  embed: 'embed-1'
  speech: 'tts-1'
  text: 'claude-4' | 'gemini-3' | 'gpt-5'
}> = {
  defaults: {
    chat: { baseURL: 'https://gw.example.com/v1/' },
    responses: { baseURL: 'https://gw.example.com/v1/' },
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

describe('createProvider (core)', () => {
  it('supports destructuring, modality-specific return types, native protocol priority, and custom protocols', () => {
    const { data, embed, models, speech, text } = createProvider(gateway, {
      apiKey: 'gw-key',
      protocols: {
        embed: { embeddings: makeEmbedding },
        models: makeCatalog,
        speech: { speech: makeSpeech },
        text: {
          chat: makeLanguage('chat'),
          interactions: makeLanguage('interactions'),
          messages: makeLanguage('messages'),
          responses: makeLanguage('responses'),
        },
      },
    })

    expect(data.id).toBe('gateway')
    expectTypeOf(text).parameter(0).toEqualTypeOf<'claude-4' | 'gemini-3' | 'gpt-5' | (string & {})>()
    expectTypeOf(embed).parameter(0).toEqualTypeOf<'embed-1' | (string & {})>()
    expectTypeOf(speech).parameter(0).toEqualTypeOf<'tts-1' | (string & {})>()

    const claude = text('claude-4')
    expectTypeOf(claude).toEqualTypeOf<FakeLanguageModel>()
    expect(claude.protocol).toBe('messages')

    const gemini = text('gemini-3')
    expectTypeOf(gemini).toEqualTypeOf<FakeLanguageModel>()
    expect(gemini.protocol).toBe('interactions')

    const forced = text('gpt-5', { extraBody: { store: false }, protocol: 'chat' })
    expect(forced).toEqual({
      kind: 'language',
      options: {
        apiKey: 'gw-key',
        baseURL: 'https://gw.example.com/v1/',
        extraBody: { store: false },
        model: 'gpt-5',
      },
      protocol: 'chat',
    })

    const tts = speech('tts-1')
    expectTypeOf(tts).toEqualTypeOf<FakeSpeechModel>()
    expect(tts.kind).toBe('speech')

    const emb = embed('embed-1')
    expectTypeOf(emb).toEqualTypeOf<FakeEmbeddingModel>()
    expect(emb.kind).toBe('embedding')

    const catalog = models()
    expectTypeOf(catalog).toEqualTypeOf<FakeCatalog>()
    expect(catalog.options).toEqual({
      apiKey: 'gw-key',
      baseURL: 'https://gw.example.com/v1/',
    })
  })

  it('supports { baseURL } shorthand for local/custom endpoints across any registered modality', () => {
    const ollama = createProvider(
      { baseURL: 'http://localhost:11434/v1/', id: 'ollama', name: 'Ollama' },
      {
        extraBody: { think: false },
        protocols: {
          embed: { embeddings: makeEmbedding },
          models: makeCatalog,
          text: { chat: makeLanguage('chat') },
        },
      },
    )

    expect(ollama.data.id).toBe('ollama')
    expect(ollama.text('qwen3:32b')).toEqual({
      kind: 'language',
      options: {
        baseURL: 'http://localhost:11434/v1/',
        extraBody: { think: false },
        model: 'qwen3:32b',
      },
      protocol: 'chat',
    })
    expect(ollama.embed('nomic-embed-text')).toEqual({
      kind: 'embedding',
      options: {
        baseURL: 'http://localhost:11434/v1/',
        extraBody: { think: false },
        model: 'nomic-embed-text',
      },
    })
    expect(ollama.models().options).toEqual({
      baseURL: 'http://localhost:11434/v1/',
    })
  })

  it('interpolates template variables on { baseURL } shorthands and resolves models() across non-chat defaults', () => {
    const custom = createProvider(
      {
        baseURL: 'https://${resource}.openai.azure.com/openai/v1/',
        id: 'azure-custom',
      },
      {
        apiKey: 'az-key',
        headers: { 'x-session': 's-1' },
        protocols: {
          models: makeCatalog,
          text: { chat: makeLanguage('chat') },
        },
        variables: { resource: 'demo' },
      },
    )

    expect(custom.text('gpt-5')).toEqual({
      kind: 'language',
      options: {
        apiKey: 'az-key',
        baseURL: 'https://demo.openai.azure.com/openai/v1/',
        headers: { 'x-session': 's-1' },
        model: 'gpt-5',
      },
      protocol: 'chat',
    })

    expect(custom.models().options).toEqual({
      apiKey: 'az-key',
      baseURL: 'https://demo.openai.azure.com/openai/v1/',
      headers: { 'x-session': 's-1' },
    })

    const anthropicOnly: Provider = {
      defaults: {
        messages: {
          auth: { header: 'x-api-key', prefix: '' },
          baseURL: 'https://api.anthropic.com/v1',
        },
      },
      env: ['ANTHROPIC_API_KEY'],
      id: 'anthropic',
      models: {},
      name: 'Anthropic',
    }
    const client = createProvider(anthropicOnly, {
      apiKey: 'anth-key',
      protocols: { models: makeCatalog },
    })
    expect(client.models().options).toEqual({
      baseURL: 'https://api.anthropic.com/v1',
      headers: { 'x-api-key': 'anth-key' },
    })
  })

  it('falls back to template default value when OPENCODE_SESSION is not provided', () => {
    const opencode: Provider = {
      defaults: {
        messages: {
          baseURL: 'https://opencode.ai/inference/go/anthropic/v1/',
          headers: { 'x-opencode-session': '${OPENCODE_SESSION:-xsai}' },
          variables: ['OPENCODE_SESSION'],
        },
      },
      env: ['OPENCODE_API_KEY'],
      id: 'opencode-go',
      models: {},
      name: 'OpenCode Go',
    }

    const client = createProvider(opencode, {
      apiKey: 'oc-key',
      protocols: { text: { messages: makeLanguage('messages') } },
    })
    expect(client.text('claude-4').options.headers?.['x-opencode-session']).toBe('xsai')

    const overridden = client.text('claude-4', {
      headers: { 'X-Custom': 'override' },
      variables: { OPENCODE_SESSION: 'custom-session' },
    })
    expect(overridden.options.headers?.['x-opencode-session']).toBe('custom-session')
    expect(overridden.options.headers).toEqual({
      'X-Custom': 'override',
      'x-opencode-session': 'custom-session',
    })

    const caseInsensitive = createProvider(opencode, {
      apiKey: 'oc-key',
      headers: { 'X-Custom': 'from-provider' },
      protocols: { text: { messages: makeLanguage('messages') } },
    })
    expect(caseInsensitive.text('claude-4', { headers: { 'x-custom': 'from-call' } }).options.headers).toEqual({
      'x-custom': 'from-call',
      'x-opencode-session': 'xsai',
    })
  })

  it('throws clear errors synchronously in /core when a modality protocol is missing', () => {
    const provider = createProvider(gateway, {
      protocols: { text: { chat: makeLanguage('chat') } },
    })

    expect(() => provider.speech('tts-1'))
      .toThrow('No speech protocol adapters registered for provider gateway')
    expect(() => provider.models())
      .toThrow('No models protocol adapter registered for provider gateway')
  })
})
