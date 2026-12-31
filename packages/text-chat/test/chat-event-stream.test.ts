import type { EventSourceMessage } from '@xsai/shared'
import type { StepEndEvent, TextEvent } from '@xsai/text'

import { XSAIError } from '@xsai/text'
import { EventSourceDataStream } from '@xsai/text/internal'
import { describe, expect, it } from 'vitest'

import { ChatEventStream } from '../src/utils/chat-event-stream'

const wireSource = 'https://example.com/v1/chat/completions'

const readEvents = async (messages: EventSourceMessage[]): Promise<TextEvent[]> => {
  const source = new ReadableStream<EventSourceMessage>({
    start: (controller) => {
      for (const message of messages)
        controller.enqueue(message)

      controller.close()
    },
  })
  const stream = source
    .pipeThrough(new EventSourceDataStream())
    .pipeThrough(new ChatEventStream(wireSource))
  const events: TextEvent[] = []
  for await (const event of stream)
    events.push(event)
  return events
}

const message = (data: unknown): EventSourceMessage => ({ data: JSON.stringify(data) })

describe('chat event stream', () => {
  it('maps a text turn to primitive events', async () => {
    await expect(readEvents([
      message({
        choices: [{ delta: { role: 'assistant', source: wireSource }, finish_reason: null, index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: { content: 'Hello' }, finish_reason: null, index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: { content: ' world' }, finish_reason: null, index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: {}, finish_reason: 'stop', index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [],
        id: 'chatcmpl_1',
        usage: { completion_tokens: 20, prompt_tokens: 10, total_tokens: 30 },
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'text', index: 0, type: 'content.start' },
      { delta: 'Hello', index: 0, type: 'text.delta' },
      { delta: ' world', index: 0, type: 'text.delta' },
      { content: { text: 'Hello world', type: 'text' }, index: 0, type: 'content.end' },
      {
        message: {
          content: [{ text: 'Hello world', type: 'text' }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'stop',
        status: 'completed',
        type: 'step.end',
        usage: {
          cacheReadInputTokens: undefined,
          inputTokens: 10,
          outputTokens: 20,
          reasoningTokens: undefined,
          totalTokens: 30,
        },
      },
    ])
  })

  it('maps index-keyed tool call deltas to a tool-call part', async () => {
    await expect(readEvents([
      message({
        choices: [{
          delta: {
            tool_calls: [{
              function: { arguments: '', name: 'get_weather' },
              id: 'call_1',
              index: 0,
              type: 'function',
            }],
          },
          finish_reason: null,
          index: 0,
        }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{
          delta: { tool_calls: [{ function: { arguments: '{"city":' }, index: 0 }] },
          finish_reason: null,
          index: 0,
        }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{
          delta: { tool_calls: [{ function: { arguments: '"Taipei"}' }, index: 0 }] },
          finish_reason: null,
          index: 0,
        }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [],
        id: 'chatcmpl_1',
        usage: { completion_tokens: 20, prompt_tokens: 10, total_tokens: 30 },
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'tool-call', index: 0, type: 'content.start' },
      {
        callId: 'call_1',
        delta: '{"city":',
        index: 0,
        name: 'get_weather',
        type: 'tool-call.delta',
      },
      {
        callId: 'call_1',
        delta: '"Taipei"}',
        index: 0,
        name: 'get_weather',
        type: 'tool-call.delta',
      },
      {
        content: {
          arguments: '{"city":"Taipei"}',
          callId: 'call_1',
          name: 'get_weather',
          type: 'tool-call',
        },
        index: 0,
        type: 'content.end',
      },
      {
        message: {
          content: [{
            arguments: '{"city":"Taipei"}',
            callId: 'call_1',
            name: 'get_weather',
            type: 'tool-call',
          }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'tool-calls',
        status: 'completed',
        type: 'step.end',
        usage: {
          cacheReadInputTokens: undefined,
          inputTokens: 10,
          outputTokens: 20,
          reasoningTokens: undefined,
          totalTokens: 30,
        },
      },
    ])
  })

  it('merges streamed reasoning_details fragments for replay', async () => {
    const delta = (reasoning: string, ...reasoning_details: unknown[]) =>
      message({ choices: [{ delta: { reasoning, reasoning_details }, finish_reason: null, index: 0 }] })
    const events = await readEvents([
      delta('Let ', { format: 'anthropic-claude-v1', index: 0, text: 'Let ', type: 'reasoning.text' }),
      delta('me', { index: 0, text: 'me', type: 'reasoning.text' }),
      delta('', { index: 0, signature: 'sig_1', text: '', type: 'reasoning.text' }),
      delta('Next', { index: 1, text: 'Next', type: 'reasoning.text' }),
      delta('Sum', { index: 0, summary: 'Sum', type: 'reasoning.summary' }),
      delta('mary', { index: 0, summary: 'mary', type: 'reasoning.summary' }),
      delta('', { data: 'enc_1', id: 'rs_1', type: 'reasoning.encrypted' }, { data: 'enc_2', id: 'rs_2', type: 'reasoning.encrypted' }),
      message({ choices: [{ delta: {}, finish_reason: 'stop', index: 0 }] }),
      { data: '[DONE]' },
    ])

    const reasoning = events.find(event => event.type === 'content.end')
    expect(reasoning).toEqual({
      content: {
        content: [{ text: 'Let meNextSummary', type: 'text' }],
        providerMetadata: {
          chat: {
            reasoning_details: [
              { format: 'anthropic-claude-v1', index: 0, signature: 'sig_1', text: 'Let me', type: 'reasoning.text' },
              { index: 1, text: 'Next', type: 'reasoning.text' },
              { index: 0, summary: 'Summary', type: 'reasoning.summary' },
              { data: 'enc_1', id: 'rs_1', type: 'reasoning.encrypted' },
              { data: 'enc_2', id: 'rs_2', type: 'reasoning.encrypted' },
            ],
            reasoning_field: 'reasoning',
          },
        },
        type: 'reasoning',
      },
      index: 0,
      type: 'content.end',
    })
  })

  it('merges one streamed reasoning_details object for replay', async () => {
    const delta = (reasoning_details: unknown) =>
      message({ choices: [{ delta: { reasoning_details }, finish_reason: null, index: 0 }] })
    const events = await readEvents([
      delta({ thinking: 'Let ', type: 'thinking' }),
      delta({ thinking: 'me', type: 'thinking' }),
      delta({ signature: 'sig_1', type: 'thinking' }),
      message({ choices: [{ delta: {}, finish_reason: 'stop', index: 0 }] }),
    ])

    expect(events.find(event => event.type === 'content.end')).toMatchObject({
      content: { providerMetadata: { chat: { reasoning_details: { signature: 'sig_1', thinking: 'Let me', type: 'thinking' } } } },
    })
  })

  it('maps reasoning deltas to reasoning events and records the field used', async () => {
    await expect(readEvents([
      message({
        choices: [{ delta: { reasoning: 'Think' }, finish_reason: null, index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: { content: 'Done' }, finish_reason: null, index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: {}, finish_reason: 'stop', index: 0 }],
        id: 'chatcmpl_1',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'reasoning', index: 0, type: 'content.start' },
      { delta: 'Think', index: 0, type: 'reasoning.delta' },
      { contentType: 'text', index: 1, type: 'content.start' },
      { delta: 'Done', index: 1, type: 'text.delta' },
      {
        content: {
          content: [{ text: 'Think', type: 'text' }],
          providerMetadata: { chat: { reasoning_field: 'reasoning' } },
          type: 'reasoning',
        },
        index: 0,
        type: 'content.end',
      },
      { content: { text: 'Done', type: 'text' }, index: 1, type: 'content.end' },
      {
        message: {
          content: [
            {
              content: [{ text: 'Think', type: 'text' }],
              providerMetadata: { chat: { reasoning_field: 'reasoning' } },
              type: 'reasoning',
            },
            { text: 'Done', type: 'text' },
          ],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'stop',
        status: 'completed',
        type: 'step.end',
      },
    ])
  })

  it('keeps the first non-empty tool call id and name', async () => {
    await expect(readEvents([
      message({
        choices: [{
          delta: {
            tool_calls: [{
              function: { arguments: '', name: 'get_weather' },
              id: 'call_1',
              index: 0,
              type: 'function',
            }],
          },
          finish_reason: null,
          index: 0,
        }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{
          delta: { tool_calls: [{ function: { arguments: 'a', name: '' }, id: '', index: 0 }] },
          finish_reason: null,
          index: 0,
        }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{
          delta: { tool_calls: [{ function: { arguments: 'b' }, id: null, index: 0 }] },
          finish_reason: null,
          index: 0,
        }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }],
        id: 'chatcmpl_1',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'tool-call', index: 0, type: 'content.start' },
      {
        callId: 'call_1',
        delta: 'a',
        index: 0,
        name: 'get_weather',
        type: 'tool-call.delta',
      },
      {
        callId: 'call_1',
        delta: 'b',
        index: 0,
        name: 'get_weather',
        type: 'tool-call.delta',
      },
      {
        content: {
          arguments: 'ab',
          callId: 'call_1',
          name: 'get_weather',
          type: 'tool-call',
        },
        index: 0,
        type: 'content.end',
      },
      {
        message: {
          content: [{
            arguments: 'ab',
            callId: 'call_1',
            name: 'get_weather',
            type: 'tool-call',
          }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'tool-calls',
        status: 'completed',
        type: 'step.end',
      },
    ])
  })

  it('mints a call id when the wire never sends one', async () => {
    await expect(readEvents([
      message({
        choices: [{
          delta: { tool_calls: [{ function: { arguments: 'a', name: 't' }, index: 0 }] },
          finish_reason: null,
          index: 0,
        }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }],
        id: 'chatcmpl_1',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'tool-call', index: 0, type: 'content.start' },
      { callId: 'call_0', delta: 'a', index: 0, name: 't', type: 'tool-call.delta' },
      {
        content: { arguments: 'a', callId: 'call_0', name: 't', type: 'tool-call' },
        index: 0,
        type: 'content.end',
      },
      {
        message: {
          content: [{ arguments: 'a', callId: 'call_0', name: 't', type: 'tool-call' }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'tool-calls',
        status: 'completed',
        type: 'step.end',
      },
    ])
  })

  it('splits parallel tool calls streamed without index by id', async () => {
    const call = (id: string, args: string) => ({ function: { arguments: args, name: 'weather' }, id, type: 'function' })
    const events = await readEvents([
      message({ choices: [{ delta: { tool_calls: [call('a', '{"city":"Paris"}')] }, finish_reason: null, index: 0 }] }),
      message({ choices: [{ delta: { tool_calls: [call('b', '{"city":"Rome"}')] }, finish_reason: null, index: 0 }] }),
      message({ choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }] }),
      { data: '[DONE]' },
    ])

    expect((events.at(-1) as StepEndEvent).message.content).toEqual([
      { arguments: '{"city":"Paris"}', callId: 'a', name: 'weather', type: 'tool-call' },
      { arguments: '{"city":"Rome"}', callId: 'b', name: 'weather', type: 'tool-call' },
    ])
  })

  it('reports cached tokens alongside verbatim input tokens', async () => {
    await expect(readEvents([
      message({
        choices: [{ delta: { content: 'hi' }, finish_reason: 'stop', index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [],
        id: 'chatcmpl_1',
        usage: {
          completion_tokens: 20,
          prompt_cache_hit_tokens: 4,
          prompt_tokens: 10,
          prompt_tokens_details: { cached_tokens: 6 },
          total_tokens: 30,
        },
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'text', index: 0, type: 'content.start' },
      { delta: 'hi', index: 0, type: 'text.delta' },
      { content: { text: 'hi', type: 'text' }, index: 0, type: 'content.end' },
      {
        message: {
          content: [{ text: 'hi', type: 'text' }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'stop',
        status: 'completed',
        type: 'step.end',
        usage: {
          cacheReadInputTokens: 6,
          inputTokens: 10,
          outputTokens: 20,
          reasoningTokens: undefined,
          totalTokens: 30,
        },
      },
    ])
  })

  it('ignores null usage on non-terminal chunks', async () => {
    await expect(readEvents([
      message({
        choices: [{ delta: { content: 'hi' }, finish_reason: 'stop', index: 0 }],
        id: 'chatcmpl_1',
        usage: null,
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'text', index: 0, type: 'content.start' },
      { delta: 'hi', index: 0, type: 'text.delta' },
      { content: { text: 'hi', type: 'text' }, index: 0, type: 'content.end' },
      {
        message: {
          content: [{ text: 'hi', type: 'text' }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'stop',
        status: 'completed',
        type: 'step.end',
      },
    ])
  })

  it('maps refusal deltas to a refusal part', async () => {
    await expect(readEvents([
      message({
        choices: [{ delta: { content: null, refusal: '' }, finish_reason: null, index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: { content: null, refusal: 'I refuse' }, finish_reason: null, index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: { content: 'more', refusal: 'x' }, finish_reason: null, index: 0 }],
        id: 'chatcmpl_1',
      }),
      message({
        choices: [{ delta: {}, finish_reason: 'stop', index: 0 }],
        id: 'chatcmpl_1',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'refusal', index: 0, type: 'content.start' },
      { delta: 'I refuse', index: 0, type: 'refusal.delta' },
      { contentType: 'text', index: 1, type: 'content.start' },
      { delta: 'more', index: 1, type: 'text.delta' },
      { delta: 'x', index: 0, type: 'refusal.delta' },
      { content: { refusal: 'I refusex', type: 'refusal' }, index: 0, type: 'content.end' },
      { content: { text: 'more', type: 'text' }, index: 1, type: 'content.end' },
      {
        message: {
          content: [
            { refusal: 'I refusex', type: 'refusal' },
            { text: 'more', type: 'text' },
          ],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'refusal',
        status: 'completed',
        type: 'step.end',
      },
    ])
  })

  it('skips delta-less choice frames and rejects on malformed chunks', async () => {
    await expect(readEvents([
      { data: '{"choices":[{"index":0,"finish_reason":null}],"id":"chatcmpl_1"}' },
      message({
        choices: [{ delta: { content: 'hi' }, finish_reason: 'stop', index: 0 }],
        id: 'chatcmpl_1',
      }),
      { data: 'not json' },
      { data: '[DONE]' },
    ])).rejects.toMatchObject({
      cause: expect.any(SyntaxError) as unknown,
      code: 'invalid-response',
      message: 'malformed event data',
    })
  })

  it('maps provider error chunks to a step.end error', async () => {
    const events = await readEvents([
      message({
        error: { message: 'Internal server error', type: 'server_error' },
      }),
      { data: '[DONE]' },
    ])

    expect(events).toEqual([
      { type: 'step.start' },
      {
        error: expect.any(XSAIError) as unknown,
        message: { content: [], role: 'assistant', source: wireSource },
        status: 'failed',
        type: 'step.end',
      },
    ])
    expect((events[1] as StepEndEvent).error).toMatchObject({
      cause: { message: 'Internal server error', type: 'server_error' },
      code: 'model-error',
      message: 'Internal server error',
    })
  })

  it('reports the model that answered', async () => {
    const events = await readEvents([
      message({ choices: [{ delta: { content: 'Hi' }, finish_reason: 'stop', index: 0 }], id: 'chatcmpl_1', model: 'served-model' }),
    ])

    expect(events.at(-1)).toMatchObject({ model: 'served-model', type: 'step.end' })
  })

  it('ignores empty-string finish_reason on intermediate chunks', async () => {
    const events = await readEvents([
      message({ choices: [{ delta: { content: 'Hello' }, finish_reason: '', index: 0 }], id: 'chatcmpl_1' }),
      message({ choices: [{ delta: { content: ' world' }, finish_reason: '', index: 0 }], id: 'chatcmpl_1' }),
      message({ choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], id: 'chatcmpl_1' }),
      { data: '[DONE]' },
    ])

    expect(events).toEqual([
      { type: 'step.start' },
      { contentType: 'text', index: 0, type: 'content.start' },
      { delta: 'Hello', index: 0, type: 'text.delta' },
      { delta: ' world', index: 0, type: 'text.delta' },
      { content: { text: 'Hello world', type: 'text' }, index: 0, type: 'content.end' },
      {
        message: {
          content: [{ text: 'Hello world', type: 'text' }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'stop',
        status: 'completed',
        type: 'step.end',
      },
    ])
  })

  it('treats a stream with only empty-string finish_reason chunks as truncated', async () => {
    await expect(readEvents([
      message({ choices: [{ delta: { content: 'Hello' }, finish_reason: '', index: 0 }], id: 'chatcmpl_1' }),
      { data: '[DONE]' },
    ])).rejects.toMatchObject({ code: 'truncated-stream' })
  })
})
