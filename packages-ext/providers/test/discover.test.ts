import type { ModuleImporter } from '../src'

import { describe, expect, it, vi } from 'vitest'

import { createProviders, discoverProtocols } from '../src'

describe('discoverProtocols', () => {
  it('discovers all built-in protocols from the umbrella xsai package when installed', async () => {
    const protocols = await discoverProtocols()
    expect(Object.keys(protocols).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'chat',
      'decisions',
      'embeddings',
      'generations',
      'messages',
      'responses',
      'speech',
      'systemone',
      'transcriptions',
    ])
  })

  it('silently falls back to individual @xsai/* subpackages when umbrella xsai is missing', async () => {
    const fakeChat = () => 'chat-model'
    const fakeSpeech = () => 'speech-model'
    const fakeTranscriptions = () => 'transcription-model'

    const importer: ModuleImporter = async (specifier) => {
      if (specifier === '@xsai/text-chat')
        return { chat: fakeChat }
      if (specifier === '@xsai/audio')
        return { speech: fakeSpeech, transcriptions: fakeTranscriptions }
      throw new Error(`Cannot find package '${specifier}'`)
    }

    const protocols = await discoverProtocols(importer)
    expect(protocols).toEqual({
      chat: fakeChat,
      speech: fakeSpeech,
      transcriptions: fakeTranscriptions,
    })
  })

  it('returns an empty map silently when no xsAI packages are installed', async () => {
    const importer: ModuleImporter = async (specifier) => {
      throw new Error(`Cannot find package '${specifier}'`)
    }

    expect(await discoverProtocols(importer)).toEqual({})
  })

  it('allows zero-config createProviders() when protocols are omitted', async () => {
    const fetch = vi.fn(async () => Response.json({
      openai: {
        env: ['OPENAI_API_KEY'],
        id: 'openai',
        models: {
          'gpt-5': {
            api: { responses: { base_url: 'https://api.openai.com/v1' } },
            id: 'gpt-5',
            name: 'GPT-5',
            type: 'chat',
          },
          'tts-1': {
            api: { speech: { base_url: 'https://api.openai.com/v1' } },
            id: 'tts-1',
            name: 'TTS 1',
            type: 'speech',
          },
        },
        name: 'OpenAI',
      },
    }))

    const providers = createProviders()
    expect(await providers.refresh({ fetch })).toBe(true)
    expect(providers.models('openai').map(m => m.id)).toEqual(['gpt-5', 'tts-1'])
    expect(typeof providers.model('openai', 'gpt-5', { apiKey: 'sk-test' })).toBe('function')
    expect(typeof providers.model('openai', 'tts-1', { apiKey: 'sk-test' })).toBe('function')
  })
})
