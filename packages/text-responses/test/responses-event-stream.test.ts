import type { EventSourceMessage } from '@xsai/shared'
import type { StepEndEvent, TextEvent } from '@xsai/text'

import { XSAIError } from '@xsai/text'
import { EventSourceDataStream } from '@xsai/text/internal'
import { describe, expect, it } from 'vitest'

import { ResponsesEventStream } from '../src/utils/responses-event-stream'

const wireSource = 'https://example.com/v1/responses'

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
    .pipeThrough(new ResponsesEventStream(wireSource))
  const events: TextEvent[] = []
  for await (const event of stream)
    events.push(event)
  return events
}

const message = (data: unknown): EventSourceMessage => ({ data: JSON.stringify(data) })

describe('responses event stream', () => {
  it('does not complete a provider part that is absent from final output', async () => {
    const events = await readEvents([
      message({ item: { id: 'ws_1', status: 'in_progress', type: 'web_search_call' }, output_index: 0, type: 'response.output_item.added' }),
      message({ response: { output: [], status: 'completed' }, type: 'response.completed' }),
      { data: '[DONE]' },
    ])

    expect(events).toEqual([
      { type: 'step.start' },
      { message: { content: [], role: 'assistant', source: wireSource }, reason: 'stop', status: 'completed', type: 'step.end' },
    ])
  })

  it('finishes completed responses with stop or tool-calls like the other wires', async () => {
    const text = { content: [{ annotations: [], text: 'Hi', type: 'output_text' }], id: 'msg_1', role: 'assistant', status: 'completed', type: 'message' }
    const call = { arguments: '{}', call_id: 'call_1', id: 'fc_1', name: 'weather', status: 'completed', type: 'function_call' }
    const reasonOf = async (output: unknown[]) => (await readEvents([
      message({ response: { output, status: 'completed' }, type: 'response.completed' }),
      { data: '[DONE]' },
    ])).find((event): event is StepEndEvent => event.type === 'step.end')?.reason

    await expect(reasonOf([text])).resolves.toBe('stop')
    await expect(reasonOf([text, call])).resolves.toBe('tool-calls')
  })

  it('finishes with refusal when a streamed refusal has no final output', async () => {
    const events = await readEvents([
      message({ content_index: 0, delta: 'No.', output_index: 0, type: 'response.refusal.delta' }),
      message({ response: { status: 'completed' }, type: 'response.completed' }),
      { data: '[DONE]' },
    ])

    expect(events.find(event => event.type === 'step.end')).toMatchObject({ reason: 'refusal', status: 'completed' })
  })

  it('does not turn a local function result into provider content', async () => {
    const events = await readEvents([
      message({ response: { output: [{ call_id: 'call_1', id: 'fco_1', output: 'sunny', status: 'completed', type: 'function_call_output' }], status: 'completed' }, type: 'response.completed' }),
      { data: '[DONE]' },
    ])

    expect(events.filter(event => event.type === 'content.start' || event.type === 'content.end')).toEqual([])
    expect(events.at(-1)).toMatchObject({ message: { content: [] } })
  })

  it('takes streamed URL citations from the authoritative completed output', async () => {
    const citation = { end_index: 5, start_index: 0, title: 'Source', type: 'url_citation', url: 'https://example.com' }
    const events = await readEvents([
      message({ annotation: citation, annotation_index: 0, content_index: 0, item_id: 'msg_1', output_index: 0, type: 'response.output_text.annotation.added' }),
      message({ response: { output: [{ content: [{ annotations: [citation], text: 'Found', type: 'output_text' }], id: 'msg_1', role: 'assistant', status: 'completed', type: 'message' }], status: 'completed' }, type: 'response.completed' }),
      { data: '[DONE]' },
    ])

    expect(events.filter(event => event.type === 'content.end')).toEqual([{
      content: { providerMetadata: { responses: { citations: [citation], itemId: 'msg_1', status: 'completed' } }, text: 'Found', type: 'text' },
      index: 0,
      type: 'content.end',
    }])
    expect(events.at(-1)).toMatchObject({ message: { content: [{ providerMetadata: { responses: { citations: [citation], itemId: 'msg_1', status: 'completed' } } }] } })
  })

  it('preserves all citation annotations on text parts', async () => {
    const annotations = [
      {
        end_index: 7,
        start_index: 0,
        title: 'Source',
        type: 'url_citation',
        url: 'https://example.com',
      },
      { file_id: 'file_1', filename: 'paper.pdf', index: 0, type: 'file_citation' },
      {
        container_id: 'container_1',
        end_index: 12,
        file_id: 'file_2',
        filename: 'result.txt',
        index: null,
        start_index: 8,
        type: 'container_file_citation',
      },
      { file_id: 'file_3', index: 1, type: 'file_path' },
    ]
    const outputMessage = {
      content: [{ annotations, text: 'Found it here', type: 'output_text' }],
      id: 'message_1',
      role: 'assistant',
      status: 'completed',
      type: 'message',
    }
    const events = await readEvents([
      message({
        content_index: 0,
        output_index: 0,
        part: outputMessage.content[0],
        type: 'response.content_part.done',
      }),
      message({
        response: { id: 'resp_1', output: [outputMessage], status: 'completed' },
        type: 'response.completed',
      }),
      { data: '[DONE]' },
    ])

    expect(events).toContainEqual({
      content: {
        providerMetadata: { responses: { citations: annotations, itemId: 'message_1', status: 'completed' } },
        text: 'Found it here',
        type: 'text',
      },
      index: 0,
      type: 'content.end',
    })
    expect(events.at(-1)).toMatchObject({
      message: {
        content: [{
          providerMetadata: { responses: { citations: annotations, itemId: 'message_1', status: 'completed' } },
          text: 'Found it here',
          type: 'text',
        }],
      },
      type: 'step.end',
    })
  })

  it('keeps hosted output items in the assistant message', async () => {
    const hostedSearch = {
      action: { queries: ['xsai'], type: 'search' },
      id: 'search_1',
      status: 'completed',
      type: 'web_search_call',
    }
    const outputMessage = {
      content: [{ annotations: [], text: 'Found it', type: 'output_text' }],
      id: 'message_1',
      role: 'assistant',
      status: 'completed',
      type: 'message',
    }
    const events = await readEvents([
      message({
        response: {
          id: 'resp_1',
          output: [hostedSearch, outputMessage],
          status: 'completed',
        },
        type: 'response.completed',
      }),
      { data: '[DONE]' },
    ])

    expect(events.at(-1)).toMatchObject({
      message: {
        content: [{ type: 'provider', value: hostedSearch }, { text: 'Found it', type: 'text' }],
      },
      status: 'completed',
      type: 'step.end',
    })
    expect(events.at(-1)).not.toHaveProperty('message.providerMetadata')
    expect(events.at(-1)).not.toHaveProperty('message.content.0.providerMetadata')
    expect(events.filter(event => event.type === 'content.start')).toEqual([
      { contentType: 'provider', index: 0, type: 'content.start' },
      { contentType: 'text', index: 1, type: 'content.start' },
    ])
  })

  it('maps Responses output events to text primitive events', async () => {
    await expect(readEvents([
      message({
        response: { id: 'resp_1', status: 'in_progress' },
        type: 'response.created',
      }),
      message({
        item: {
          arguments: '',
          call_id: 'call_1',
          id: 'fc_1',
          name: 'weather',
          status: 'in_progress',
          type: 'function_call',
        },
        output_index: 0,
        type: 'response.output_item.added',
      }),
      message({
        delta: '{"location":',
        item_id: 'fc_1',
        output_index: 0,
        type: 'response.function_call_arguments.delta',
      }),
      message({
        item: {
          arguments: '{"location":"Taipei"}',
          call_id: 'call_1',
          id: 'fc_1',
          name: 'weather',
          status: 'completed',
          type: 'function_call',
        },
        output_index: 0,
        type: 'response.output_item.done',
      }),
      message({
        item: {
          content: [],
          id: 'message_1',
          role: 'assistant',
          status: 'in_progress',
          type: 'message',
        },
        output_index: 1,
        type: 'response.output_item.added',
      }),
      message({
        content_index: 0,
        delta: 'Hello',
        item_id: 'message_1',
        output_index: 1,
        type: 'response.output_text.delta',
      }),
      message({
        item: {
          content: [{ annotations: [], text: 'Hello', type: 'output_text' }],
          id: 'message_1',
          role: 'assistant',
          status: 'completed',
          type: 'message',
        },
        output_index: 1,
        type: 'response.output_item.done',
      }),
      message({
        response: {
          error: null,
          id: 'resp_1',
          incomplete_details: null,
          output: [
            {
              arguments: '{"location":"Taipei"}',
              call_id: 'call_1',
              id: 'fc_1',
              name: 'weather',
              status: 'completed',
              type: 'function_call',
            },
            {
              content: [{ annotations: [], text: 'Hello', type: 'output_text' }],
              id: 'message_1',
              role: 'assistant',
              status: 'completed',
              type: 'message',
            },
          ],
          status: 'completed',
          usage: {
            input_tokens: 3,
            output_tokens: 2,
            total_tokens: 5,
          },
        },
        type: 'response.completed',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'tool-call', index: 0, type: 'content.start' },
      {
        callId: 'call_1',
        delta: '{"location":',
        index: 0,
        name: 'weather',
        type: 'tool-call.delta',
      },
      {
        content: {
          arguments: '{"location":"Taipei"}',
          callId: 'call_1',
          name: 'weather',
          providerMetadata: { responses: { itemId: 'fc_1', status: 'completed' } },
          type: 'tool-call',
        },
        index: 0,
        type: 'content.end',
      },
      { contentType: 'text', index: 1, type: 'content.start' },
      { delta: 'Hello', index: 1, type: 'text.delta' },
      { content: { providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, text: 'Hello', type: 'text' }, index: 1, type: 'content.end' },
      {
        message: {
          content: [
            {
              arguments: '{"location":"Taipei"}',
              callId: 'call_1',
              name: 'weather',
              providerMetadata: { responses: { itemId: 'fc_1', status: 'completed' } },
              type: 'tool-call',
            },
            { providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, text: 'Hello', type: 'text' },
          ],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'tool-calls',
        status: 'completed',
        type: 'step.end',
        usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
      },
    ])
  })

  it('maps refusal content to a refusal part, not text', async () => {
    await expect(readEvents([
      message({
        response: { id: 'resp_1', status: 'in_progress' },
        type: 'response.created',
      }),
      message({
        item: {
          content: [],
          id: 'message_1',
          role: 'assistant',
          status: 'in_progress',
          type: 'message',
        },
        output_index: 0,
        type: 'response.output_item.added',
      }),
      message({
        content_index: 0,
        delta: 'I cannot',
        item_id: 'message_1',
        output_index: 0,
        type: 'response.refusal.delta',
      }),
      message({
        item: {
          content: [{ refusal: 'I cannot help', type: 'refusal' }],
          id: 'message_1',
          role: 'assistant',
          status: 'completed',
          type: 'message',
        },
        output_index: 0,
        type: 'response.output_item.done',
      }),
      message({
        response: {
          id: 'resp_1',
          output: [{
            content: [{ refusal: 'I cannot help', type: 'refusal' }],
            id: 'message_1',
            role: 'assistant',
            status: 'completed',
            type: 'message',
          }],
          status: 'completed',
        },
        type: 'response.completed',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'refusal', index: 0, type: 'content.start' },
      { delta: 'I cannot', index: 0, type: 'refusal.delta' },
      { content: { providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, refusal: 'I cannot help', type: 'refusal' }, index: 0, type: 'content.end' },
      {
        message: {
          content: [{ providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, refusal: 'I cannot help', type: 'refusal' }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'refusal',
        status: 'completed',
        type: 'step.end',
      },
    ])
  })

  it('keeps a message item\'s text and refusal as separate parts', async () => {
    await expect(readEvents([
      message({
        item: {
          content: [],
          id: 'message_1',
          role: 'assistant',
          status: 'in_progress',
          type: 'message',
        },
        output_index: 0,
        type: 'response.output_item.added',
      }),
      message({
        content_index: 0,
        item_id: 'message_1',
        output_index: 0,
        part: { text: '', type: 'output_text' },
        type: 'response.content_part.added',
      }),
      message({
        content_index: 0,
        delta: 'partial',
        item_id: 'message_1',
        output_index: 0,
        type: 'response.output_text.delta',
      }),
      message({
        content_index: 0,
        item_id: 'message_1',
        output_index: 0,
        part: { text: 'partial', type: 'output_text' },
        type: 'response.content_part.done',
      }),
      message({
        content_index: 1,
        item_id: 'message_1',
        output_index: 0,
        part: { refusal: '', type: 'refusal' },
        type: 'response.content_part.added',
      }),
      message({
        content_index: 1,
        delta: 'I cannot',
        item_id: 'message_1',
        output_index: 0,
        type: 'response.refusal.delta',
      }),
      message({
        content_index: 1,
        item_id: 'message_1',
        output_index: 0,
        part: { refusal: 'I cannot continue', type: 'refusal' },
        type: 'response.content_part.done',
      }),
      message({
        item: {
          content: [
            { annotations: [], text: 'partial', type: 'output_text' },
            { refusal: 'I cannot continue', type: 'refusal' },
          ],
          id: 'message_1',
          role: 'assistant',
          status: 'completed',
          type: 'message',
        },
        output_index: 0,
        type: 'response.output_item.done',
      }),
      message({
        response: {
          id: 'resp_1',
          output: [{
            content: [
              { annotations: [], text: 'partial', type: 'output_text' },
              { refusal: 'I cannot continue', type: 'refusal' },
            ],
            id: 'message_1',
            role: 'assistant',
            status: 'completed',
            type: 'message',
          }],
          status: 'completed',
        },
        type: 'response.completed',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'text', index: 0, type: 'content.start' },
      { delta: 'partial', index: 0, type: 'text.delta' },
      // Parts end with their message item, which is the only event that has `status` and `phase`.
      { contentType: 'refusal', index: 1, type: 'content.start' },
      { delta: 'I cannot', index: 1, type: 'refusal.delta' },
      { content: { providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, text: 'partial', type: 'text' }, index: 0, type: 'content.end' },
      { content: { providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, refusal: 'I cannot continue', type: 'refusal' }, index: 1, type: 'content.end' },
      {
        message: {
          content: [
            { providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, text: 'partial', type: 'text' },
            { providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, refusal: 'I cannot continue', type: 'refusal' },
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

  it.each(['server_error', null])('maps OpenAI error events with code %s to a step.end error', async (code) => {
    const events = await readEvents([
      message({
        code,
        message: 'something went wrong',
        param: null,
        sequence_number: 1,
        type: 'error',
      }),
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
      cause: { code, message: 'something went wrong', param: null },
      code: 'model-error',
      message: 'something went wrong',
    })
  })

  it('maps provider error events to a step.end error', async () => {
    const events = await readEvents([
      message({
        error: { code: 'server_error', message: 'something went wrong' },
        type: 'error',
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
      cause: { code: 'server_error', message: 'something went wrong' },
      code: 'model-error',
      message: 'something went wrong',
    })
  })

  it('maps failed responses to a step.end error', async () => {
    const events = await readEvents([
      message({
        response: {
          error: { code: 'server_error', message: 'something went wrong' },
          id: 'resp_1',
          incomplete_details: null,
          output: [],
          status: 'failed',
          usage: null,
        },
        type: 'response.failed',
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
      cause: { code: 'server_error', message: 'something went wrong' },
      code: 'model-error',
      message: 'something went wrong',
    })
  })

  it('does not use a failed response envelope as the error cause', async () => {
    const events = await readEvents([
      message({
        response: {
          error: null,
          id: 'resp_1',
          incomplete_details: null,
          output: [],
          status: 'failed',
          usage: null,
        },
        type: 'response.failed',
      }),
      { data: '[DONE]' },
    ])

    expect((events[1] as StepEndEvent).error).toMatchObject({
      code: 'model-error',
      message: 'response failed',
    })
    expect((events[1] as StepEndEvent).error).not.toMatchObject({
      cause: { id: 'resp_1', status: 'failed' },
    })
  })

  it('maps reasoning text output and incomplete reasons', async () => {
    await expect(readEvents([
      message({
        item: {
          id: 'reasoning_1',
          type: 'reasoning',
        },
        output_index: 0,
        type: 'response.output_item.added',
      }),
      message({
        content_index: 0,
        delta: 'Think',
        item_id: 'reasoning_1',
        output_index: 0,
        type: 'response.reasoning_text.delta',
      }),
      message({
        content_index: 0,
        item_id: 'reasoning_1',
        output_index: 0,
        text: 'Think',
        type: 'response.reasoning_text.done',
      }),
      message({
        delta: ' more',
        output_index: 0,
        type: 'response.reasoning_summary_text.delta',
      }),
      message({
        item: {
          content: [{ text: 'Think', type: 'reasoning_text' }],
          encrypted_content: 'encrypted',
          id: 'reasoning_1',
          summary: [{ text: 'Think more', type: 'summary_text' }],
          type: 'reasoning',
        },
        output_index: 0,
        type: 'response.output_item.done',
      }),
      message({
        response: {
          error: null,
          id: 'resp_1',
          incomplete_details: { reason: 'max_output_tokens' },
          output: [{
            content: [{ text: 'Think', type: 'reasoning_text' }],
            encrypted_content: 'encrypted',
            id: 'reasoning_1',
            status: 'incomplete',
            summary: [{ text: 'Think more', type: 'summary_text' }],
            type: 'reasoning',
          }],
          status: 'incomplete',
          usage: null,
        },
        type: 'response.incomplete',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'reasoning', index: 0, type: 'content.start' },
      { delta: 'Think', index: 0, type: 'reasoning.delta' },
      { delta: ' more', index: 0, type: 'reasoning.delta' },
      {
        content: {
          content: [
            { text: 'Think more', type: 'summary' },
            { text: 'Think', type: 'text' },
          ],
          providerMetadata: { responses: { encryptedContent: 'encrypted', itemId: 'reasoning_1' } },
          type: 'reasoning',
        },
        index: 0,
        type: 'content.end',
      },
      {
        message: {
          content: [{
            content: [
              { text: 'Think more', type: 'summary' },
              { text: 'Think', type: 'text' },
            ],
            providerMetadata: { responses: { encryptedContent: 'encrypted', itemId: 'reasoning_1' } },
            type: 'reasoning',
          }],
          role: 'assistant',
          source: wireSource,
        },
        reason: 'length',
        status: 'incomplete',
        type: 'step.end',
      },
    ])
  })

  it('finishes incomplete without a reason as incomplete, not stop', async () => {
    await expect(readEvents([
      message({
        response: {
          error: null,
          id: 'resp_1',
          incomplete_details: null,
          output: [],
          status: 'incomplete',
          usage: null,
        },
        type: 'response.incomplete',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      {
        message: { content: [], role: 'assistant', source: wireSource },
        status: 'incomplete',
        type: 'step.end',
      },
    ])
  })

  it('does not infer refusal for cancelled responses', async () => {
    await expect(readEvents([
      message({
        response: {
          error: null,
          id: 'resp_1',
          incomplete_details: null,
          output: [{
            content: [{ refusal: 'I cannot help', type: 'refusal' }],
            id: 'message_1',
            role: 'assistant',
            status: 'completed',
            type: 'message',
          }],
          status: 'cancelled',
          usage: null,
        },
        type: 'response.incomplete',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      { contentType: 'refusal', index: 0, type: 'content.start' },
      { content: { providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, refusal: 'I cannot help', type: 'refusal' }, index: 0, type: 'content.end' },
      {
        message: {
          content: [{ providerMetadata: { responses: { itemId: 'message_1', status: 'completed' } }, refusal: 'I cannot help', type: 'refusal' }],
          role: 'assistant',
          source: wireSource,
        },
        status: 'cancelled',
        type: 'step.end',
      },
    ])
  })

  it('passes through unmodelled terminal statuses instead of mapping them to stop', async () => {
    await expect(readEvents([
      message({
        response: {
          error: null,
          id: 'resp_1',
          incomplete_details: null,
          output: [],
          status: 'cancelled',
          usage: null,
        },
        type: 'response.incomplete',
      }),
      { data: '[DONE]' },
    ])).resolves.toEqual([
      { type: 'step.start' },
      {
        message: { content: [], role: 'assistant', source: wireSource },
        status: 'cancelled',
        type: 'step.end',
      },
    ])
  })

  it('rejects unknown response statuses as protocol errors', async () => {
    const messages = [
      message({
        response: {
          error: null,
          id: 'resp_1',
          incomplete_details: null,
          output: [],
          status: 'future_status',
          usage: null,
        },
        type: 'response.completed',
      }),
      { data: '[DONE]' },
    ]
    let error: unknown
    try {
      await readEvents(messages)
    }
    catch (cause) {
      error = cause
    }

    expect(error).toMatchObject({
      cause: { message: 'unknown response status: future_status' },
      code: 'protocol-error',
      message: 'failed to normalize wire event',
    })
    expect((error as { cause?: unknown }).cause).not.toBeInstanceOf(XSAIError)
  })
})
