import type { Message, Tool } from '@xsai/text'

import { describe, expect, it } from 'vitest'

import { normalizeInput as normalizeWireInput } from '../src/utils/normalize-input'
import { normalizeTools } from '../src/utils/normalize-tools'

const normalizeInput = (input: Parameters<typeof normalizeWireInput>[0]) => normalizeWireInput(input, 'https://example.com/v1/responses')

describe('normalizeInput', () => {
  it('normalizes a string to a user message', () => {
    expect(normalizeInput('Hello')).toEqual([{
      content: 'Hello',
      role: 'user',
      type: 'message',
    }])
  })

  it('normalizes message content and response items', () => {
    const input: Message[] = [
      {
        content: [{ text: 'Be concise.', type: 'text' }],
        role: 'system',
      },
      {
        content: [
          { data: new URL('https://example.com/image.png'), detail: 'high', type: 'image' },
          { data: new URL('https://example.com/document.pdf'), type: 'file' },
          { data: 'https://example.com/string-document.pdf', type: 'file' },
          { data: 'JVBERi0xLjQ=', type: 'file' },
          { text: 'What is in these files?', type: 'text' },
        ],
        role: 'user',
      },
      {
        content: [
          {
            arguments: '{"location":"Taipei"}',
            callId: 'call_1',
            name: 'weather',
            type: 'tool-call',
          },
        ],
        role: 'assistant',
      },
      {
        content: [{ callId: 'call_1', output: '{"temperature":24}', type: 'tool-result' }],
        role: 'user',
      },
    ]

    expect(normalizeInput(input)).toEqual([
      {
        content: [{ text: 'Be concise.', type: 'input_text' }],
        role: 'system',
        type: 'message',
      },
      {
        content: [
          { detail: 'high', image_url: 'https://example.com/image.png', type: 'input_image' },
          { file_url: 'https://example.com/document.pdf', type: 'input_file' },
          { file_url: 'https://example.com/string-document.pdf', type: 'input_file' },
          { file_data: 'JVBERi0xLjQ=', type: 'input_file' },
          { text: 'What is in these files?', type: 'input_text' },
        ],
        role: 'user',
        type: 'message',
      },
      {
        arguments: '{"location":"Taipei"}',
        call_id: 'call_1',
        name: 'weather',
        type: 'function_call',
      },
      {
        call_id: 'call_1',
        output: '{"temperature":24}',
        type: 'function_call_output',
      },
    ])
  })

  it('replays refusal parts as refusal content', () => {
    expect(normalizeInput([{
      content: [
        { refusal: 'I cannot help', type: 'refusal' },
        { text: 'partial', type: 'text' },
      ],
      role: 'assistant',
    }])).toEqual([
      {
        content: [
          { refusal: 'I cannot help', type: 'refusal' },
          { text: 'partial', type: 'output_text' },
        ],
        role: 'assistant',
        type: 'message',
      },
    ])
  })

  it('sends inline data URLs as file data', () => {
    expect(normalizeInput([{
      content: [{ data: 'data:application/pdf;base64,JVBERi0xLjQ=', type: 'file' }],
      role: 'user',
    }])).toEqual([{
      content: [{ file_data: 'data:application/pdf;base64,JVBERi0xLjQ=', type: 'input_file' }],
      role: 'user',
      type: 'message',
    }])
  })

  it('sends only remote URLs as file URLs', () => {
    expect(normalizeInput([{
      content: [
        { data: 'DATA:application/pdf;base64,JVBERi0xLjQ=', type: 'file' },
        { data: 'file:///tmp/document.pdf', type: 'file' },
      ],
      role: 'user',
    }])).toEqual([{
      content: [
        { file_data: 'DATA:application/pdf;base64,JVBERi0xLjQ=', type: 'input_file' },
        { file_data: 'file:///tmp/document.pdf', type: 'input_file' },
      ],
      role: 'user',
      type: 'message',
    }])
  })

  it('normalizes rich tool result content', () => {
    expect(normalizeInput([{
      content: [{
        callId: 'call_1',
        output: [
          { data: new URL('https://example.com/result.png'), detail: 'low', type: 'image' },
          { text: '{"temperature":24}', type: 'text' },
        ],
        type: 'tool-result',
      }],
      role: 'user',
    }])).toEqual([{
      call_id: 'call_1',
      output: [
        { detail: 'low', image_url: 'https://example.com/result.png', type: 'input_image' },
        { text: '{"temperature":24}', type: 'input_text' },
      ],
      type: 'function_call_output',
    }])
  })

  it('preserves a single text tool result block as an array', () => {
    expect(normalizeInput([{
      content: [{
        callId: 'call_1',
        output: [{ text: 'done', type: 'text' }],
        type: 'tool-result',
      }],
      role: 'user',
    }])).toEqual([{
      call_id: 'call_1',
      output: [{ text: 'done', type: 'input_text' }],
      type: 'function_call_output',
    }])
  })

  it('replays same-source reasoning metadata as a reasoning item', () => {
    const reasoning = {
      content: [{ text: 'Summary', type: 'summary' as const }, { text: 'private', type: 'text' as const }],
      providerMetadata: { responses: { encryptedContent: 'opaque', itemId: 'rs_1' } },
      type: 'reasoning' as const,
    }

    expect(normalizeInput([{ content: [reasoning], role: 'assistant', source: 'https://example.com/v1/responses' }])).toEqual([{
      encrypted_content: 'opaque',
      id: 'rs_1',
      summary: [{ text: 'Summary', type: 'summary_text' }],
      type: 'reasoning',
    }])
    expect(normalizeInput([{ content: [reasoning], role: 'assistant', source: 'https://other.example/v1/responses' }])).toEqual([])
    expect(normalizeInput([{ content: [reasoning], role: 'assistant' }])).toEqual([])
  })

  it('preserves assistant output order', () => {
    expect(normalizeInput([{
      content: [
        { providerMetadata: { responses: { itemId: 'message_1', phase: 'commentary', status: 'completed' } }, text: 'answer', type: 'text' },
        {
          content: [
            { text: 'summary', type: 'summary' },
            { text: 'private thought', type: 'text' },
          ],
          providerMetadata: { responses: { encryptedContent: 'redacted thought', itemId: 'reasoning_1' } },
          type: 'reasoning',
        },
        {
          arguments: '{}',
          callId: 'call_1',
          name: 'lookup',
          providerMetadata: { responses: { itemId: 'fc_1', status: 'completed' } },
          type: 'tool-call',
        },
      ],
      role: 'assistant',
      source: 'https://example.com/v1/responses',
    }])).toEqual([
      {
        content: [{ text: 'answer', type: 'output_text' }],
        id: 'message_1',
        phase: 'commentary',
        role: 'assistant',
        status: 'completed',
        type: 'message',
      },
      {
        encrypted_content: 'redacted thought',
        id: 'reasoning_1',
        summary: [{ text: 'summary', type: 'summary_text' }],
        type: 'reasoning',
      },
      {
        arguments: '{}',
        call_id: 'call_1',
        id: 'fc_1',
        name: 'lookup',
        status: 'completed',
        type: 'function_call',
      },
    ])
  })

  it('skips reasoning without replay metadata', () => {
    expect(normalizeInput([{
      content: [
        { content: [{ text: 'unreplayable', type: 'text' }], type: 'reasoning' },
        { text: 'answer', type: 'text' },
      ],
      role: 'assistant',
    }])).toEqual([
      {
        content: [{ text: 'answer', type: 'output_text' }],
        role: 'assistant',
        type: 'message',
      },
    ])
  })

  it('replays item ids, phase and status only to the same source', () => {
    const content = [
      { providerMetadata: { responses: { itemId: 'msg_1', phase: 'commentary' as const, status: 'completed' } }, text: 'a', type: 'text' as const },
      { providerMetadata: { responses: { itemId: 'msg_1', phase: 'commentary' as const, status: 'completed' } }, text: 'b', type: 'text' as const },
      { providerMetadata: { responses: { itemId: 'msg_2', phase: 'final_answer' as const, status: 'completed' } }, text: 'c', type: 'text' as const },
      { arguments: '{}', callId: 'call_1', name: 'lookup', providerMetadata: { responses: { itemId: 'fc_1', status: 'completed' } }, type: 'tool-call' as const },
    ]

    expect(normalizeInput([{ content, role: 'assistant', source: 'https://example.com/v1/responses' }])).toEqual([
      { content: [{ text: 'a', type: 'output_text' }, { text: 'b', type: 'output_text' }], id: 'msg_1', phase: 'commentary', role: 'assistant', status: 'completed', type: 'message' },
      { content: [{ text: 'c', type: 'output_text' }], id: 'msg_2', phase: 'final_answer', role: 'assistant', status: 'completed', type: 'message' },
      { arguments: '{}', call_id: 'call_1', id: 'fc_1', name: 'lookup', status: 'completed', type: 'function_call' },
    ])
    expect(normalizeInput([{ content, role: 'assistant', source: 'https://example.com/v1/messages' }])).toEqual([
      { content: [{ text: 'a', type: 'output_text' }, { text: 'b', type: 'output_text' }, { text: 'c', type: 'output_text' }], role: 'assistant', type: 'message' },
      { arguments: '{}', call_id: 'call_1', name: 'lookup', type: 'function_call' },
    ])
  })
})

describe('normalizeTools', () => {
  it('normalizes function tools and preserves the optional description', () => {
    const tools: Tool[] = [
      {
        description: 'Get the weather.',
        inputSchema: {
          schema: {
            additionalProperties: false,
            properties: { location: { type: 'string' } },
            required: ['location'],
            type: 'object',
          },
        },
        name: 'weather',
        outputSchema: {
          schema: {
            properties: { temperature: { type: 'number' } },
            type: 'object',
          },
        },
      },
      {
        inputSchema: { schema: { type: 'object' } },
        name: 'noop',
      },
    ]

    expect(normalizeTools(tools)).toEqual([
      {
        description: 'Get the weather.',
        name: 'weather',
        parameters: tools[0].inputSchema.schema,
        strict: false,
        type: 'function',
      },
      {
        name: 'noop',
        parameters: { type: 'object' },
        strict: false,
        type: 'function',
      },
    ])
    expect(normalizeTools()).toBeUndefined()
  })
})
