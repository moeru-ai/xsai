import { XSAIError } from '@xsai/text'
import { describe, expect, it } from 'vitest'

import { normalizeInput as normalizeWireInput } from '../src/utils/normalize-input'

const normalizeInput = (input: Parameters<typeof normalizeWireInput>[0]) => normalizeWireInput(input, 'https://example.com/v1/messages')

describe('normalize input', () => {
  it('hoists leading system messages into the system param', () => {
    expect(normalizeInput([
      { content: 'be brief', role: 'system' },
      { content: [{ text: 'dev note', type: 'text' }], role: 'system' },
      { content: 'hi', role: 'user' },
    ])).toEqual({
      messages: [{ content: [{ text: 'hi', type: 'text' }], role: 'user' }],
      system: [
        { text: 'be brief', type: 'text' },
        { text: 'dev note', type: 'text' },
      ],
    })
  })

  it('keeps later system messages in place', () => {
    expect(normalizeInput([
      { content: 'hi', role: 'user' },
      { content: 'terse', providerMetadata: { messages: { clearAt: 'next_user_message' } }, role: 'system' },
      { content: [{ text: 'dev note', type: 'text' }], role: 'system' },
    ])).toEqual({
      messages: [
        { content: [{ text: 'hi', type: 'text' }], role: 'user' },
        { clear_at: 'next_user_message', content: [{ text: 'terse', type: 'text' }], role: 'system' },
        { content: [{ text: 'dev note', type: 'text' }], role: 'system' },
      ],
    })
  })

  it('places cache breakpoints on text parts', () => {
    const cacheControl = { type: 'ephemeral' } as const
    expect(normalizeInput([
      { content: [{ providerMetadata: { messages: { cacheControl } }, text: 'stable', type: 'text' }], role: 'system' },
      { content: [{ providerMetadata: { messages: { cacheControl } }, text: 'hi', type: 'text' }], role: 'user' },
    ])).toEqual({
      messages: [{ content: [{ cache_control: cacheControl, text: 'hi', type: 'text' }], role: 'user' }],
      system: [{ cache_control: cacheControl, text: 'stable', type: 'text' }],
    })
  })

  it('maps tool calls and results to tool_use/tool_result blocks', () => {
    expect(normalizeInput([
      { content: 'weather?', role: 'user' },
      {
        content: [{
          arguments: '{"city":"Taipei"}',
          callId: 'toolu_1',
          name: 'weather',
          type: 'tool-call',
        }],
        role: 'assistant',
      },
      {
        content: [{ callId: 'toolu_1', isError: true, output: 'boom', type: 'tool-result' }],
        role: 'user',
      },
    ])).toEqual({
      messages: [
        { content: [{ text: 'weather?', type: 'text' }], role: 'user' },
        {
          content: [{
            id: 'toolu_1',
            input: { city: 'Taipei' },
            name: 'weather',
            type: 'tool_use',
          }],
          role: 'assistant',
        },
        {
          content: [{
            content: 'boom',
            is_error: true,
            tool_use_id: 'toolu_1',
            type: 'tool_result',
          }],
          role: 'user',
        },
      ],
    })
  })

  it('replays same-source reasoning as it came and skips other sources', () => {
    const content = [
      {
        content: [{ text: 'Think', type: 'text' as const }, { text: 'summary text', type: 'summary' as const }],
        providerMetadata: { messages: { signature: 'sig_1' } },
        type: 'reasoning' as const,
      },
      { content: [], providerMetadata: { messages: { redactedData: 'redacted-data' } }, type: 'reasoning' as const },
      { content: [{ text: 'unsigned', type: 'text' as const }], type: 'reasoning' as const },
      { text: 'Done', type: 'text' as const },
    ]

    expect(normalizeInput([{ content, role: 'assistant', source: 'https://example.com/v1/messages' }])).toEqual({
      messages: [{
        content: [
          { signature: 'sig_1', thinking: 'Think', type: 'thinking' },
          { data: 'redacted-data', type: 'redacted_thinking' },
          { thinking: 'unsigned', type: 'thinking' },
          { text: 'Done', type: 'text' },
        ],
        role: 'assistant',
      }],
    })
    expect(normalizeInput([{ content, role: 'assistant', source: 'https://example.com/v1/responses' }])).toEqual({
      messages: [{ content: [{ text: 'Done', type: 'text' }], role: 'assistant' }],
    })
  })

  it('maps image parts to url or base64 sources', () => {
    expect(normalizeInput([{
      content: [
        { data: 'https://example.com/cat.png', type: 'image' },
        { data: 'data:image/png;base64,aGVsbG8=', type: 'image' },
        { data: 'data:image/png;charset=utf-8;name=cat.png;base64,aGVs\nbG8=', type: 'image' },
      ],
      role: 'user',
    }])).toEqual({
      messages: [{
        content: [
          { source: { type: 'url', url: 'https://example.com/cat.png' }, type: 'image' },
          { source: { data: 'aGVsbG8=', media_type: 'image/png', type: 'base64' }, type: 'image' },
          { source: { data: 'aGVs\nbG8=', media_type: 'image/png', type: 'base64' }, type: 'image' },
        ],
        role: 'user',
      }],
    })
  })

  it('replays refusal parts as text blocks', () => {
    expect(normalizeInput([{ content: [{ refusal: 'I cannot help', type: 'refusal' }], role: 'assistant' }])).toEqual({
      messages: [{ content: [{ text: 'I cannot help', type: 'text' }], role: 'assistant' }],
    })
  })

  it('drops empty refusal parts', () => {
    expect(normalizeInput([{ content: [{ refusal: '', type: 'refusal' }, { text: 'ok', type: 'text' }], role: 'assistant' }])).toEqual({
      messages: [{ content: [{ text: 'ok', type: 'text' }], role: 'assistant' }],
    })
  })

  it('maps text/plain data URLs and non-http text to text documents', () => {
    expect(normalizeInput([{
      content: [
        { data: 'data:text/plain;base64,aMOpbGxv', type: 'file' },
        { data: 'data:text/plain;charset=utf-8;base64,aGk=', type: 'file' },
        { data: 'note: buy milk', type: 'file' },
        { data: 'data:text/plain,hello%20world', type: 'file' },
        { data: 'https://example.com/doc.pdf', type: 'file' },
      ],
      role: 'user',
    }])).toEqual({
      messages: [{
        content: [
          { source: { data: 'héllo', media_type: 'text/plain', type: 'text' }, type: 'document' },
          { source: { data: 'hi', media_type: 'text/plain', type: 'text' }, type: 'document' },
          { source: { data: 'note: buy milk', media_type: 'text/plain', type: 'text' }, type: 'document' },
          { source: { data: 'data:text/plain,hello%20world', media_type: 'text/plain', type: 'text' }, type: 'document' },
          { source: { type: 'url', url: 'https://example.com/doc.pdf' }, type: 'document' },
        ],
        role: 'user',
      }],
    })
  })

  it.each([
    'data:text/plain;charset=windows-1252;base64,aOlsbG8=',
    'data:text/plain;name=note.txt; CHARSET=windows-1252;foo=bar;base64,aOls\nbG8=',
  ])('decodes text documents using the charset in %s', (data) => {
    expect(normalizeInput([{ content: [{ data, type: 'file' }], role: 'user' }])).toEqual({
      messages: [{
        content: [{ source: { data: 'héllo', media_type: 'text/plain', type: 'text' }, type: 'document' }],
        role: 'user',
      }],
    })
  })

  it('preserves PDF data URLs as base64 documents with or without parameters', () => {
    expect(normalizeInput([{
      content: [
        { data: 'data:application/pdf;base64,JVBERi0xLjc=', type: 'file' },
        { data: 'data:application/pdf;name=doc.pdf;charset=utf-8;base64,JVBERi0xLjc=', type: 'file' },
      ],
      role: 'user',
    }])).toEqual({
      messages: [{
        content: [
          { source: { data: 'JVBERi0xLjc=', media_type: 'application/pdf', type: 'base64' }, type: 'document' },
          { source: { data: 'JVBERi0xLjc=', media_type: 'application/pdf', type: 'base64' }, type: 'document' },
        ],
        role: 'user',
      }],
    })
  })

  it('maps file filename to document title', () => {
    expect(normalizeInput([{
      content: [
        { data: 'data:application/pdf;base64,JVBERi0xLjc=', filename: 'report.pdf', type: 'file' },
        { data: 'https://example.com/doc.pdf', filename: 'doc.pdf', type: 'file' },
        { data: 'plain text', filename: 'notes.txt', type: 'file' },
      ],
      role: 'user',
    }])).toEqual({
      messages: [{
        content: [
          { source: { data: 'JVBERi0xLjc=', media_type: 'application/pdf', type: 'base64' }, title: 'report.pdf', type: 'document' },
          { source: { type: 'url', url: 'https://example.com/doc.pdf' }, title: 'doc.pdf', type: 'document' },
          { source: { data: 'plain text', media_type: 'text/plain', type: 'text' }, title: 'notes.txt', type: 'document' },
        ],
        role: 'user',
      }],
    })
  })

  it('rejects non-PDF document data with an invalid-input error', () => {
    const call = () => normalizeInput([{ content: [{ data: 'data:image/png;base64,aGVsbG8=', type: 'file' }], role: 'user' }])

    expect(call).toThrow(XSAIError)
    expect(call).toThrow(expect.objectContaining({
      code: 'invalid-input',
      message: 'Anthropic documents only support PDF or plain text, got: image/png',
    }))
  })

  it.each(['', '   ', '{"city":"Tai', '{bad', 'null', '42', '"hello"', '[1,2]'])(
    'normalizes empty, malformed, or non-object tool arguments (%j) to an empty object',
    (args) => {
      expect(normalizeInput([{
        content: [{
          arguments: args,
          callId: 'toolu_1',
          name: 'weather',
          type: 'tool-call',
        }],
        role: 'assistant',
      }])).toEqual({
        messages: [{
          content: [{
            id: 'toolu_1',
            input: {},
            name: 'weather',
            type: 'tool_use',
          }],
          role: 'assistant',
        }],
      })
    },
  )
})
