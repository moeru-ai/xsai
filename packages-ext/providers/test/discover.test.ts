import type { ModuleImporter } from '../src'

import { describe, expect, it, vi } from 'vitest'

import { createProvider, createProviders, discoverProtocols } from '../src'

describe('discoverProtocols', () => {
  it('discovers all built-in modality protocols from the umbrella xsai package when installed', async () => {
    const protocols = await discoverProtocols()
    expect(Object.keys(protocols.text ?? {}).toSorted((a, b) => a.localeCompare(b))).toEqual(['chat', 'generateContent', 'messages', 'responses'])
    expect(Object.keys(protocols.embed ?? {})).toEqual(['embeddings'])
    expect(Object.keys(protocols.speech ?? {})).toEqual(['speech'])
    expect(Object.keys(protocols.transcription ?? {})).toEqual(['transcriptions'])
    expect(Object.keys(protocols.image ?? {})).toEqual(['generations'])
    expect(Object.keys(protocols.decision ?? {}).toSorted((a, b) => a.localeCompare(b))).toEqual(['decisions', 'systemone'])
    expect(typeof protocols.models).toBe('function')
  })

  it('silently falls back to individual @xsai/* subpackages when umbrella xsai is missing', async () => {
    const fakeChat = () => 'chat-model'
    const fakeSpeech = () => 'speech-model'
    const fakeTranscriptions = () => 'transcription-model'
    const fakeModels = () => ({ list: async () => [], retrieve: async () => ({ id: 'x' }) })

    const importer: ModuleImporter = async (specifier) => {
      if (specifier === '@xsai/text-chat')
        return { chat: fakeChat }
      if (specifier === '@xsai/audio')
        return { speech: fakeSpeech, transcriptions: fakeTranscriptions }
      if (specifier === '@xsai/model')
        return { models: fakeModels }
      throw new Error(`Cannot find package '${specifier}'`)
    }

    const protocols = await discoverProtocols(importer)
    expect(protocols).toEqual({
      models: fakeModels,
      speech: { speech: fakeSpeech },
      text: { chat: fakeChat },
      transcription: { transcriptions: fakeTranscriptions },
    })
  })

  it('returns an empty object silently when no xsAI packages are installed', async () => {
    const importer: ModuleImporter = async (specifier) => {
      throw new Error(`Cannot find package '${specifier}'`)
    }

    expect(await discoverProtocols(importer)).toEqual({})
  })

  it('lazily loads xsAI protocols on first invocation for zero-config createProvider and createProviders', async () => {
    const fetch = vi.fn(async () => Response.json({
      data: [{ created: 1, id: 'gpt-5', owned_by: 'openai' }],
    }))

    const { models } = createProvider({ baseURL: 'https://api.openai.com/v1/' }, {
      apiKey: 'sk-test',
      fetch,
    })

    const list = await models().list()
    expect(list.map(m => m.id)).toEqual(['gpt-5'])

    const all = createProviders({
      openai: { baseURL: 'https://api.openai.com/v1/' },
    }, {
      apiKey: 'sk-test',
      fetch,
    })
    const list2 = await all.models('openai').list()
    expect(list2.map(m => m.id)).toEqual(['gpt-5'])
  })
})
