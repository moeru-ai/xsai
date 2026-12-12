/* eslint-disable no-template-curly-in-string */
import type { HttpOptions, Provider, ProvidersData } from '../src/core'

import { XSAIError } from '@xsai/shared'
import { describe, expect, expectTypeOf, it } from 'vitest'

import { createProviders } from '../src/core'

interface FakeCatalog { kind: 'catalog', options: Omit<HttpOptions, 'extraBody' | 'model' | 'path'> }
interface FakeImageModel { kind: 'image', options: HttpOptions }
interface FakeLanguageModel { kind: 'language', options: HttpOptions, protocol: string }

const makeLanguage = (protocol: string) =>
  (options: HttpOptions): FakeLanguageModel => ({ kind: 'language', options, protocol })

const makeImage = (options: HttpOptions): FakeImageModel => ({ kind: 'image', options })
const makeCatalog = (options: Omit<HttpOptions, 'extraBody' | 'model' | 'path'>): FakeCatalog => ({ kind: 'catalog', options })

const data: ProvidersData<'ollama' | 'openai' | 'opencode-go' | 'openrouter'> = {
  'ollama': { baseURL: 'http://localhost:11434/v1/' },
  'openai': {
    defaults: {
      chat: { baseURL: 'https://api.openai.com/v1' },
      generations: { baseURL: 'https://api.openai.com/v1' },
      responses: { baseURL: 'https://api.openai.com/v1' },
    },
    env: ['OPENAI_API_KEY'],
    id: 'openai',
    models: {
      'gpt-5': {
        id: 'gpt-5',
        name: 'GPT-5',
        routes: Object.fromEntries([
          ['responses', { baseURL: 'https://api.openai.com/v1', protocol: 'responses' }],
          ['chat', { baseURL: 'https://api.openai.com/v1', protocol: 'chat' }],
        ]),
        type: 'chat',
      },
      'gpt-image-1': {
        id: 'gpt-image-1',
        name: 'GPT Image 1',
        routes: {
          generations: { baseURL: 'https://api.openai.com/v1', protocol: 'generations' },
        },
        type: 'image',
      },
    },
    name: 'OpenAI',
  },
  'opencode-go': {
    defaults: {
      messages: {
        baseURL: 'https://opencode.ai/inference/go/anthropic/v1/',
        headers: { 'x-opencode-session': '${OPENCODE_SESSION}' },
        variables: ['OPENCODE_SESSION'],
      },
    },
    env: ['OPENCODE_API_KEY'],
    id: 'opencode-go',
    models: {
      'claude-4': {
        id: 'claude-4',
        name: 'Claude 4',
        routes: {
          messages: {
            baseURL: 'https://opencode.ai/inference/go/anthropic/v1/',
            headers: { 'x-opencode-session': '${OPENCODE_SESSION}' },
            protocol: 'messages',
            variables: ['OPENCODE_SESSION'],
          },
        },
        type: 'chat',
      },
    },
    name: 'OpenCode Go',
  },
  'openrouter': {
    defaults: {
      chat: { baseURL: 'https://openrouter.ai/api/v1/' },
    },
    env: ['OPENROUTER_API_KEY'],
    id: 'openrouter',
    models: {
      'anthropic/claude-sonnet-4': {
        id: 'anthropic/claude-sonnet-4',
        name: 'Claude Sonnet 4',
        routes: {
          chat: { baseURL: 'https://openrouter.ai/api/v1/', protocol: 'chat' },
        },
        type: 'chat',
      },
    },
    name: 'OpenRouter',
  },
}

describe('createProviders (core)', () => {
  it('routes "provider/model" including hyphenated providers, nested model IDs, and local shorthands', () => {
    const keys: Record<string, string> = {
      OPENAI_API_KEY: 'sk-openai',
      OPENCODE_API_KEY: 'sk-opencode',
      OPENROUTER_API_KEY: 'sk-openrouter',
    }

    const { image, models, text } = createProviders(data, {
      apiKey: p => p.env.map(name => keys[name]).find(Boolean),
      protocols: {
        image: { generations: makeImage },
        models: makeCatalog,
        text: {
          chat: makeLanguage('chat'),
          messages: makeLanguage('messages'),
          responses: makeLanguage('responses'),
        },
      },
    })

    const gpt = text('openai/gpt-5')
    expectTypeOf(gpt).toEqualTypeOf<FakeLanguageModel>()
    expect(gpt).toEqual({
      kind: 'language',
      options: { apiKey: 'sk-openai', baseURL: 'https://api.openai.com/v1', model: 'gpt-5' },
      protocol: 'responses',
    })

    const opencode = text('opencode-go/claude-4', { variables: { OPENCODE_SESSION: 'sess-1' } })
    expect(opencode).toEqual({
      kind: 'language',
      options: {
        apiKey: 'sk-opencode',
        baseURL: 'https://opencode.ai/inference/go/anthropic/v1/',
        headers: { 'x-opencode-session': 'sess-1' },
        model: 'claude-4',
      },
      protocol: 'messages',
    })

    const openrouter = text('openrouter/anthropic/claude-sonnet-4')
    expect(openrouter.options.model).toBe('anthropic/claude-sonnet-4')
    expect(openrouter.options.apiKey).toBe('sk-openrouter')

    const ollama = text('ollama/qwen3:32b')
    expect(ollama).toEqual({
      kind: 'language',
      options: { baseURL: 'http://localhost:11434/v1/', model: 'qwen3:32b' },
      protocol: 'chat',
    })

    const img = image('openai/gpt-image-1')
    expectTypeOf(img).toEqualTypeOf<FakeImageModel>()
    expect(img.options).toEqual({ apiKey: 'sk-openai', baseURL: 'https://api.openai.com/v1', model: 'gpt-image-1' })

    expect(models('openai').options).toEqual({
      apiKey: 'sk-openai',
      baseURL: 'https://api.openai.com/v1',
    })
  })

  it('throws typed XSAIError for malformed identifiers, unknown providers, and unsupported protocols', () => {
    const { image, text } = createProviders(data, {
      protocols: { text: { chat: makeLanguage('chat') } },
    })

    expect(() => text('gpt-5')).toThrow(XSAIError)
    expect(() => text('gpt-5')).toThrow('Expected "provider/model" identifier, received "gpt-5"')
    expect(() => text('unknown/gpt-5')).toThrow('Unknown provider "unknown"')
    expect(() => image('openai/gpt-image-1')).toThrow(
      expect.objectContaining({ code: 'unsupported-protocol' }),
    )
  })

  it('preserves per-modality "provider/model" autocomplete when composing typed providers', () => {
    const openai: Provider<{ embed: 'text-embedding-3-small', text: 'gpt-5' }> = data.openai as Provider<{ embed: 'text-embedding-3-small', text: 'gpt-5' }>
    const anthropic: Provider<{ text: 'claude-4' }> = data['opencode-go'] as Provider<{ text: 'claude-4' }>

    const composed = createProviders({
      anthropic,
      ollama: { baseURL: 'http://localhost:11434/v1/' },
      openai,
    }, {
      protocols: {
        embed: { embeddings: makeImage },
        text: { chat: makeLanguage('chat'), messages: makeLanguage('messages'), responses: makeLanguage('responses') },
      },
    })

    expectTypeOf(composed.text).parameter(0).toEqualTypeOf<'anthropic/claude-4' | 'openai/gpt-5' | `ollama/${string}` | (string & {})>()
    expectTypeOf(composed.embed).parameter(0).toEqualTypeOf<'openai/text-embedding-3-small' | `ollama/${string}` | (string & {})>()
    expectTypeOf(composed.models).parameter(0).toEqualTypeOf<'anthropic' | 'ollama' | 'openai' | (string & {})>()

    const openaiClient = composed.provider('openai')
    expect(composed.provider('openai')).toBe(openaiClient)
    expectTypeOf(openaiClient.text).parameter(0).toEqualTypeOf<'gpt-5' | (string & {})>()
    expectTypeOf(openaiClient.embed).parameter(0).toEqualTypeOf<'text-embedding-3-small' | (string & {})>()
    expect(openaiClient.text('gpt-5').options.model).toBe('gpt-5')
  })
})
