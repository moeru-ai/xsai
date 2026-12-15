import type { EventSourceMessage } from '@xsai/shared'
import type { StepEndEvent, TextEvent } from '@xsai/text'

import { XSAIError } from '@xsai/text'
import { EventSourceDataStream } from '@xsai/text/internal'
import { describe, expect, it } from 'vitest'

import { MessagesEventStream } from '../src/utils/messages-event-stream'

const wireSource = 'https://example.com/v1/messages'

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
    .pipeThrough(new MessagesEventStream(wireSource))
  const events: TextEvent[] = []
  for await (const event of stream)
    events.push(event)
  return events
}

const message = (data: unknown): EventSourceMessage => ({ data: JSON.stringify(data) })

describe('messages event stream', () => {
  it('maps Messages output events to text primitive events', async () => {
    await expect(readEvents([
      message({
        message: {
          id: 'msg_1',
          usage: { cache_read_input_tokens: 4, input_tokens: 10, output_tokens: 1 },
        },
        type: 'message_start',
      }),
      message({
        content_block: { text: '', type: 'text' },
        index: 0,
        type: 'content_block_start',
      }),
      message({
        delta: { text: 'Hello', type: 'text_delta' },
        index: 0,
        type: 'content_block_delta',
      }),
      message({ index: 0, type: 'content_block_stop' }),
      message({
        content_block: { id: 'toolu_1', input: {}, name: 'weather', type: 'tool_use' },
        index: 1,
        type: 'content_block_start',
      }),
      message({
        delta: { partial_json: '{"city":', type: 'input_json_delta' },
        index: 1,
        type: 'content_block_delta',
      }),
      message({
        delta: { partial_json: '"Taipei"}', type: 'input_json_delta' },
        index: 1,
        type: 'content_block_delta',
      }),
      message({ index: 1, type: 'content_block_stop' }),
      message({
        delta: { stop_reason: 'tool_use' },
        type: 'message_delta',
        usage: { output_tokens: 20 },
      }),
      message({ type: 'message_stop' }),
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'text', index: 0, type: 'content.start' },
      { delta: 'Hello', index: 0, type: 'text.delta' },
      { content: { text: 'Hello', type: 'text' }, index: 0, type: 'content.end' },
      { contentType: 'tool-call', index: 1, type: 'content.start' },
      {
        callId: 'toolu_1',
        delta: '{"city":',
        index: 1,
        name: 'weather',
        type: 'tool-call.delta',
      },
      {
        callId: 'toolu_1',
        delta: '"Taipei"}',
        index: 1,
        name: 'weather',
        type: 'tool-call.delta',
      },
      {
        content: {
          arguments: '{"city":"Taipei"}',
          callId: 'toolu_1',
          id: 'toolu_1',
          name: 'weather',
          type: 'tool-call',
        },
        index: 1,
        type: 'content.end',
      },
      {
        message: {
          content: [
            { text: 'Hello', type: 'text' },
            {
              arguments: '{"city":"Taipei"}',
              callId: 'toolu_1',
              id: 'toolu_1',
              name: 'weather',
              type: 'tool-call',
            },
          ],
          id: 'msg_1',
          role: 'assistant',
          source: wireSource,
        },
        reason: 'tool-calls',
        status: 'completed',
        type: 'step.end',
        usage: {
          cacheCreationInputTokens: undefined,
          cacheReadInputTokens: 4,
          inputTokens: 14,
          outputTokens: 20,
          reasoningTokens: undefined,
          totalTokens: 34,
        },
      },
    ])
  })

  it('keeps redacted thinking data in providerMetadata', async () => {
    const events = await readEvents([
      message({ message: { id: 'msg_1', usage: {} }, type: 'message_start' }),
      message({ content_block: { data: 'redacted-data', type: 'redacted_thinking' }, index: 0, type: 'content_block_start' }),
      message({ index: 0, type: 'content_block_stop' }),
      message({ delta: { stop_reason: 'end_turn' }, type: 'message_delta', usage: {} }),
      message({ type: 'message_stop' }),
    ])

    expect(events.find(event => event.type === 'content.end')).toEqual({
      content: { content: [], providerMetadata: { messages: { redactedData: 'redacted-data' } }, type: 'reasoning' },
      index: 0,
      type: 'content.end',
    })
  })

  it('assembles thinking blocks with streamed signatures', async () => {
    await expect(readEvents([
      message({
        message: { id: 'msg_1', usage: { input_tokens: 5, output_tokens: 1 } },
        type: 'message_start',
      }),
      message({
        content_block: { thinking: '', type: 'thinking' },
        index: 0,
        type: 'content_block_start',
      }),
      message({
        delta: { thinking: 'Think', type: 'thinking_delta' },
        index: 0,
        type: 'content_block_delta',
      }),
      message({
        delta: { signature: 'sig_1', type: 'signature_delta' },
        index: 0,
        type: 'content_block_delta',
      }),
      message({ index: 0, type: 'content_block_stop' }),
      message({
        delta: { stop_reason: 'end_turn' },
        type: 'message_delta',
        usage: { output_tokens: 8, output_tokens_details: { thinking_tokens: 5 } },
      }),
      message({ type: 'message_stop' }),
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'reasoning', index: 0, type: 'content.start' },
      { delta: 'Think', index: 0, type: 'reasoning.delta' },
      {
        content: {
          content: [{ text: 'Think', type: 'text' }],
          providerMetadata: { messages: { signature: 'sig_1' } },
          type: 'reasoning',
        },
        index: 0,
        type: 'content.end',
      },
      {
        message: {
          content: [{
            content: [{ text: 'Think', type: 'text' }],
            providerMetadata: { messages: { signature: 'sig_1' } },
            type: 'reasoning',
          }],
          id: 'msg_1',
          role: 'assistant',
          source: wireSource,
        },
        reason: 'stop',
        status: 'completed',
        type: 'step.end',
        usage: {
          cacheCreationInputTokens: undefined,
          cacheReadInputTokens: undefined,
          inputTokens: 5,
          outputTokens: 8,
          reasoningTokens: 5,
          totalTokens: 13,
        },
      },
    ])
  })

  it('maps a refusal stop reason to a step.end refusal', async () => {
    await expect(readEvents([
      message({
        message: { id: 'msg_1', usage: { input_tokens: 10 } },
        type: 'message_start',
      }),
      message({
        delta: { stop_reason: 'refusal', stop_sequence: null },
        type: 'message_delta',
        usage: { output_tokens: 0 },
      }),
      message({ type: 'message_stop' }),
    ])).resolves.toEqual([
      { type: 'step.start' },
      {
        message: { content: [], id: 'msg_1', role: 'assistant', source: wireSource },
        reason: 'refusal',
        status: 'completed',
        type: 'step.end',
        usage: {
          cacheCreationInputTokens: undefined,
          cacheReadInputTokens: undefined,
          inputTokens: 10,
          outputTokens: 0,
          reasoningTokens: undefined,
          totalTokens: 10,
        },
      },
    ])
  })

  it('counts cache reads and cache writes in inputTokens', async () => {
    const events = await readEvents([
      message({
        message: { id: 'msg_1', usage: { cache_creation_input_tokens: 30, cache_read_input_tokens: 20, input_tokens: 10 } },
        type: 'message_start',
      }),
      message({
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        type: 'message_delta',
        usage: { output_tokens: 5, output_tokens_details: { thinking_tokens: 3 } },
      }),
      message({ type: 'message_stop' }),
    ])

    expect((events.at(-1) as StepEndEvent).usage).toEqual({
      cacheCreationInputTokens: 30,
      cacheReadInputTokens: 20,
      inputTokens: 60,
      outputTokens: 5,
      reasoningTokens: 3,
      totalTokens: 65,
    })
  })

  it('maps provider error events to a step.end error', async () => {
    const events = await readEvents([
      message({ content_block: { id: 'srvtoolu_1', input: {}, name: 'web_search', type: 'server_tool_use' }, index: 0, type: 'content_block_start' }),
      message({
        error: { message: 'Overloaded', type: 'overloaded_error' },
        type: 'error',
      }),
    ])

    expect(events).toEqual([
      { type: 'step.start' },
      { contentType: 'provider', index: 0, type: 'content.start' },
      { content: { type: 'provider', value: null }, index: 0, type: 'content.end' },
      {
        error: expect.any(XSAIError) as unknown,
        message: { content: [{ type: 'provider', value: null }], role: 'assistant', source: wireSource },
        status: 'failed',
        type: 'step.end',
      },
    ])
    expect((events.at(-1) as StepEndEvent).error).toMatchObject({
      cause: { message: 'Overloaded', type: 'overloaded_error' },
      code: 'model-error',
      message: 'Overloaded',
    })
  })

  it('reports the model that answered', async () => {
    const events = await readEvents([
      message({ message: { id: 'msg_1', model: 'served-model', usage: { input_tokens: 1, output_tokens: 1 } }, type: 'message_start' }),
      message({ type: 'message_stop' }),
    ])

    expect(events.at(-1)).toMatchObject({ model: 'served-model', type: 'step.end' })
  })
})
