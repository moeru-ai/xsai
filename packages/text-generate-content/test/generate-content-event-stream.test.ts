import type { EventSourceMessage } from '@xsai/shared'
import type { TextEvent } from '@xsai/text'

import { EventSourceDataStream } from '@xsai/text/internal'
import { describe, expect, it } from 'vitest'

import { GenerateContentEventStream } from '../src/utils/generate-content-event-stream'

const wireSource = 'https://example.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse'

const readEvents = async (chunks: unknown[]): Promise<TextEvent[]> => {
  const source = new ReadableStream<EventSourceMessage>({
    start: (controller) => {
      for (const chunk of chunks)
        controller.enqueue({ data: JSON.stringify(chunk) })
      controller.close()
    },
  })
  const events: TextEvent[] = []
  for await (const event of source.pipeThrough(new EventSourceDataStream()).pipeThrough(new GenerateContentEventStream(wireSource)))
    events.push(event)
  return events
}

const stepEnd = (events: TextEvent[]) => events.find(event => event.type === 'step.end')

const grounding = {
  groundingChunks: [{ web: { title: 'example.com', uri: 'https://example.com/a' } }],
  groundingSupports: [{ groundingChunkIndices: [0], segment: { endIndex: 11, startIndex: 0, text: 'Spain won.' } }],
  webSearchQueries: ['euro 2024 winner'],
}

describe('generate content event stream', () => {
  it('joins text slices and puts the grounding on the last text part', async () => {
    const events = await readEvents([
      { candidates: [{ content: { parts: [{ text: 'Spain ' }], role: 'model' } }], modelVersion: 'gemini-test' },
      { candidates: [{ content: { parts: [{ text: 'won.' }], role: 'model' } }] },
      {
        candidates: [{ content: { parts: [{ text: '', thoughtSignature: 'sig-text' }], role: 'model' }, finishReason: 'STOP', groundingMetadata: grounding }],
        usageMetadata: { cachedContentTokenCount: 2, candidatesTokenCount: 5, promptTokenCount: 10, thoughtsTokenCount: 3, toolUsePromptTokenCount: 4, totalTokenCount: 22 },
      },
    ])

    expect(events.filter(event => event.type === 'text.delta').map(event => event.delta)).toEqual(['Spain ', 'won.'])
    expect(stepEnd(events)).toEqual({
      message: {
        content: [{
          providerMetadata: { generateContent: { groundingMetadata: grounding, thoughtSignature: 'sig-text' } },
          text: 'Spain won.',
          type: 'text',
        }],
        role: 'assistant',
        source: wireSource,
      },
      model: 'gemini-test',
      reason: 'stop',
      status: 'completed',
      type: 'step.end',
      usage: { cacheReadInputTokens: 2, inputTokens: 14, outputTokens: 8, reasoningTokens: 3, totalTokens: 22 },
    })
  })

  it('keeps thoughts, function calls, and built-in tool parts apart', async () => {
    const toolCall = { thoughtSignature: 'sig-search', toolCall: { args: { queries: ['weather'] }, id: 'srv_1', toolType: 'GOOGLE_SEARCH_WEB' } }
    const toolResponse = { thoughtSignature: 'sig-result', toolResponse: { id: 'srv_1', response: {}, toolType: 'GOOGLE_SEARCH_WEB' } }
    const events = await readEvents([
      { candidates: [{ content: { parts: [{ text: 'Plan', thought: true }], role: 'model' } }] },
      { candidates: [{ content: { parts: [toolCall, toolResponse], role: 'model' } }] },
      { candidates: [{ content: { parts: [{ text: 'Checking.' }], role: 'model' } }] },
      {
        candidates: [{
          content: {
            parts: [
              { functionCall: { args: { city: 'Utqiagvik' }, id: 'fc_1', name: 'weather' }, thoughtSignature: 'sig-call' },
              { functionCall: { args: { city: 'Oslo' }, id: 'fc_2', name: 'weather' } },
            ],
            role: 'model',
          },
          finishReason: 'STOP',
        }],
      },
    ])

    expect(stepEnd(events)).toMatchObject({
      message: {
        content: [
          { content: [{ text: 'Plan', type: 'text' }], type: 'reasoning' },
          { type: 'provider', value: toolCall },
          { type: 'provider', value: toolResponse },
          { text: 'Checking.', type: 'text' },
          { arguments: '{"city":"Utqiagvik"}', callId: 'fc_1', name: 'weather', providerMetadata: { generateContent: { thoughtSignature: 'sig-call' } }, type: 'tool-call' },
          { arguments: '{"city":"Oslo"}', callId: 'fc_2', name: 'weather', type: 'tool-call' },
        ],
      },
      reason: 'tool-calls',
      status: 'completed',
    })
    const content = stepEnd(events)?.message.content
    expect(Array.isArray(content) && content[5]).not.toHaveProperty('providerMetadata')
  })

  it('gives a call without a wire id a fallback id', async () => {
    const events = await readEvents([
      { candidates: [{ content: { parts: [{ functionCall: { args: {}, name: 'now' } }], role: 'model' }, finishReason: 'STOP' }] },
    ])
    expect(stepEnd(events)).toMatchObject({ message: { content: [{ arguments: '{}', callId: 'call_0', name: 'now', type: 'tool-call' }] } })
  })

  it('maps finish reasons and blocked prompts', async () => {
    await expect(readEvents([{ candidates: [{ content: { parts: [{ text: 'Cut' }] }, finishReason: 'MAX_TOKENS' }] }]).then(stepEnd))
      .resolves
      .toMatchObject({ reason: 'length', status: 'incomplete' })
    await expect(readEvents([{ candidates: [{ finishReason: 'SAFETY' }] }]).then(stepEnd))
      .resolves
      .toMatchObject({ reason: 'content-filter', status: 'incomplete' })
    await expect(readEvents([{ candidates: [{ finishReason: 'MISSING_THOUGHT_SIGNATURE' }] }]).then(stepEnd))
      .resolves
      .toMatchObject({ reason: 'MISSING_THOUGHT_SIGNATURE', status: 'incomplete' })
    await expect(readEvents([{ promptFeedback: { blockReason: 'SAFETY' } }]).then(stepEnd))
      .resolves
      .toMatchObject({ reason: 'content-filter', status: 'incomplete' })
  })

  it('fails on an error chunk and on a stream without a finish reason', async () => {
    await expect(readEvents([{ error: { code: 400, message: 'Bad request', status: 'INVALID_ARGUMENT' } }]).then(stepEnd))
      .resolves
      .toMatchObject({ error: { code: 'model-error', message: 'Bad request' }, status: 'failed' })
    await expect(readEvents([{ candidates: [{ content: { parts: [{ text: 'Hi' }] } }] }]))
      .rejects
      .toMatchObject({ code: 'truncated-stream' })
  })
})
