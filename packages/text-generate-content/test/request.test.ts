import type { LanguageModelOptions, Message } from '@xsai/text'

import { collect, tool } from '@xsai/text'
import { describe, expect, it } from 'vitest'

import { generateContent } from '../src'

const sseResponse = (chunks: unknown[]): Response => new Response(chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join(''))

const done = [{ candidates: [{ content: { parts: [{ text: 'ok' }], role: 'model' }, finishReason: 'STOP' }] }]

const capture = async (options: LanguageModelOptions, model = 'gemini-test') => {
  const requests: { body: Record<string, unknown>, headers: Headers, url: string }[] = []
  const languageModel = generateContent({
    apiKey: 'test-key',
    baseURL: 'https://example.com/v1beta/',
    fetch: async (request) => {
      requests.push({ body: JSON.parse(await request.text()) as Record<string, unknown>, headers: request.headers, url: request.url })
      return sseResponse(done)
    },
    model,
  })
  await collect(await languageModel(options))
  return requests[0]
}

const source = 'https://example.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse'

describe('generate content request', () => {
  it('sends the stream URL, the key header, and the generation config', async () => {
    const request = await capture({
      input: [{ content: 'Be brief.', role: 'system' }, { content: 'Hi', role: 'user' }],
      maxOutputTokens: 64,
      providerOptions: { generateContent: { tools: [{ googleSearch: {} }] } },
      reasoningEffort: 'low',
      stopSequences: ['END'],
      temperature: 0.5,
      toolChoice: 'required',
      tools: [tool({ description: 'Weather', inputSchema: { properties: { city: { type: 'string' } }, type: 'object' }, name: 'weather' })],
    })

    expect(request.url).toBe(source)
    expect(request.headers.get('x-goog-api-key')).toBe('test-key')
    expect(request.headers.get('authorization')).toBeNull()
    expect(request.body).toEqual({
      contents: [{ parts: [{ text: 'Hi' }], role: 'user' }],
      generationConfig: { maxOutputTokens: 64, stopSequences: ['END'], temperature: 0.5, thinkingConfig: { thinkingLevel: 'low' } },
      systemInstruction: { parts: [{ text: 'Be brief.' }] },
      toolConfig: { functionCallingConfig: { mode: 'ANY' } },
      tools: [
        { googleSearch: {} },
        { functionDeclarations: [{ description: 'Weather', name: 'weather', parametersJsonSchema: { properties: { city: { type: 'string' } }, type: 'object' } }] },
      ],
    })
  })

  it('keeps a model resource name and sends the server-side tool flag', async () => {
    const request = await capture({
      input: 'Hi',
      providerOptions: { generateContent: { includeServerSideToolInvocations: true, tools: [{ googleSearch: {} }] } },
    }, 'tunedModels/mine')
    expect(request.url).toBe('https://example.com/v1beta/tunedModels/mine:streamGenerateContent?alt=sse')
    expect(request.body).toMatchObject({ toolConfig: { includeServerSideToolInvocations: true }, tools: [{ googleSearch: {} }] })
    expect(request.body).not.toHaveProperty('generationConfig')
  })

  it('replays native parts and signatures to the same endpoint', async () => {
    const toolCall = { thoughtSignature: 'sig-search', toolCall: { args: { queries: ['weather'] }, id: 'srv_1', toolType: 'GOOGLE_SEARCH_WEB' } }
    const input: Message[] = [
      { content: 'Weather in the northernmost US city?', role: 'user' },
      {
        content: [
          { content: [{ text: 'Plan', type: 'text' }], providerMetadata: { generateContent: { thoughtSignature: 'sig-thought' } }, type: 'reasoning' },
          { type: 'provider', value: toolCall },
          { providerMetadata: { generateContent: { groundingMetadata: {}, thoughtSignature: 'sig-text' } }, text: 'Utqiagvik.', type: 'text' },
          { arguments: '{"city":"Utqiagvik"}', callId: 'fc_1', name: 'weather', providerMetadata: { generateContent: { thoughtSignature: 'sig-call' } }, type: 'tool-call' },
          { arguments: '{"city":"Oslo"}', callId: 'fc_2', name: 'weather', type: 'tool-call' },
        ],
        role: 'assistant',
        source,
      },
      {
        content: [
          { callId: 'fc_1', output: 'Cold.', type: 'tool-result' },
          { callId: 'fc_2', isError: true, output: [{ text: 'No data.', type: 'text' }, { data: 'data:image/png;base64,AAAA', type: 'image' }], type: 'tool-result' },
        ],
        role: 'user',
      },
    ]
    const request = await capture({ input })

    expect(request.body.contents).toEqual([
      { parts: [{ text: 'Weather in the northernmost US city?' }], role: 'user' },
      {
        parts: [
          { text: 'Plan', thought: true, thoughtSignature: 'sig-thought' },
          toolCall,
          { text: 'Utqiagvik.', thoughtSignature: 'sig-text' },
          { functionCall: { args: { city: 'Utqiagvik' }, id: 'fc_1', name: 'weather' }, thoughtSignature: 'sig-call' },
          { functionCall: { args: { city: 'Oslo' }, id: 'fc_2', name: 'weather' } },
        ],
        role: 'model',
      },
      {
        parts: [
          { functionResponse: { id: 'fc_1', name: 'weather', response: { output: 'Cold.' } } },
          {
            functionResponse: {
              id: 'fc_2',
              name: 'weather',
              parts: [{ inlineData: { data: 'AAAA', displayName: 'image-0', mimeType: 'image/png' } }],
              response: { error: 'No data.', images: [{ $ref: 'image-0' }] },
            },
          },
        ],
        role: 'user',
      },
    ])
  })

  it('drops native parts of another endpoint and marks its first call', async () => {
    const request = await capture({
      input: [
        { content: 'Hi', role: 'user' },
        {
          content: [
            { content: [{ text: 'Plan', type: 'text' }], type: 'reasoning' },
            { type: 'provider', value: { type: 'web_search_call' } },
            { providerMetadata: { generateContent: { thoughtSignature: 'sig-other' } }, text: 'Sure.', type: 'text' },
            { arguments: '{}', callId: 'call_a', name: 'now', type: 'tool-call' },
            { arguments: '{}', callId: 'call_b', name: 'now', type: 'tool-call' },
          ],
          role: 'assistant',
          source: 'https://example.com/v1/responses',
        },
        { content: [{ callId: 'call_a', output: '1', type: 'tool-result' }, { callId: 'call_b', output: '2', type: 'tool-result' }], role: 'user' },
        { content: 'Thanks', role: 'system' },
      ],
    })

    expect(request.body.contents).toEqual([
      { parts: [{ text: 'Hi' }], role: 'user' },
      {
        parts: [
          { text: 'Sure.' },
          { functionCall: { args: {}, id: 'call_a', name: 'now' }, thoughtSignature: 'skip_thought_signature_validator' },
          { functionCall: { args: {}, id: 'call_b', name: 'now' } },
        ],
        role: 'model',
      },
      {
        parts: [
          { functionResponse: { id: 'call_a', name: 'now', response: { output: '1' } } },
          { functionResponse: { id: 'call_b', name: 'now', response: { output: '2' } } },
        ],
        role: 'user',
      },
      { parts: [{ text: 'Thanks' }], role: 'user' },
    ])
  })

  it('sends user media as inline data or file references', async () => {
    const request = await capture({
      input: [{
        content: [
          { data: 'data:image/jpeg;base64,BBBB', type: 'image' },
          { data: new URL('https://example.com/a.pdf'), filename: 'a.pdf', type: 'file' },
          { data: 'data:audio/wav;base64,CCCC', type: 'audio' },
        ],
        role: 'user',
      }],
      outputFormat: { properties: { ok: { type: 'boolean' } }, type: 'object' },
    })
    expect(request.body).toMatchObject({
      contents: [{
        parts: [
          { inlineData: { data: 'BBBB', mimeType: 'image/jpeg' } },
          { fileData: { displayName: 'a.pdf', fileUri: 'https://example.com/a.pdf' } },
          { inlineData: { data: 'CCCC', mimeType: 'audio/wav' } },
        ],
        role: 'user',
      }],
      generationConfig: { responseJsonSchema: { properties: { ok: { type: 'boolean' } }, type: 'object' }, responseMimeType: 'application/json' },
    })
  })

  it('rejects a tool result without its call', async () => {
    await expect(capture({ input: [{ content: [{ callId: 'missing', output: 'x', type: 'tool-result' }], role: 'user' }] }))
      .rejects
      .toMatchObject({ code: 'invalid-input' })
  })
})
