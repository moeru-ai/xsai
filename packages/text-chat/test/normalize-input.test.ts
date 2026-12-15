import { XSAIError } from '@xsai/text'
import { describe, expect, it } from 'vitest'

import { normalizeInput } from '../src/utils/normalize-input'

const source = 'https://example.com/v1/chat/completions'

describe('normalize input', () => {
  it('skips foreign provider-only assistant messages', () => {
    expect(normalizeInput({
      input: [
        { content: [{ type: 'provider', value: { action: { queries: ['xsai'], type: 'search' }, id: 'ws_1', status: 'completed', type: 'web_search_call' } }], role: 'assistant', source: 'https://example.com/v1/responses' },
        { content: 'more', role: 'user' },
      ],
    }, source)).toEqual([{ content: 'more', role: 'user' }])
  })

  it('keeps system/developer roles and prepends instructions as a system message', () => {
    expect(normalizeInput({
      input: [
        { content: 'be brief', role: 'system' },
        { content: 'hi', role: 'user' },
        { content: [{ text: 'dev note', type: 'text' }], role: 'developer' },
      ],
      instructions: 'instructions',
    }, source)).toEqual([
      { content: 'instructions', role: 'system' },
      { content: 'be brief', role: 'system' },
      { content: 'hi', role: 'user' },
      { content: 'dev note', role: 'developer' },
    ])
  })

  it('replays refusal parts to the refusal field', () => {
    expect(normalizeInput({
      input: [
        {
          content: [
            { refusal: 'I cannot help', type: 'refusal' },
            { text: 'hi', type: 'text' },
          ],
          role: 'assistant',
        },
      ],
    }, source)).toEqual([
      {
        content: 'hi',
        refusal: 'I cannot help',
        role: 'assistant',
      },
    ])
  })

  it('splits tool-result parts into tool role messages', () => {
    expect(normalizeInput({
      input: [
        { content: 'weather?', role: 'user' },
        {
          content: [{
            arguments: '{"city":"Taipei"}',
            callId: 'call_1',
            id: 'call_1',
            name: 'get_weather',
            type: 'tool-call',
          }],
          role: 'assistant',
        },
        {
          content: [
            { callId: 'call_1', output: 'sunny', type: 'tool-result' },
            { text: 'thanks', type: 'text' },
          ],
          role: 'user',
        },
      ],
    }, source)).toEqual([
      { content: 'weather?', role: 'user' },
      {
        content: '',
        role: 'assistant',
        tool_calls: [{
          function: { arguments: '{"city":"Taipei"}', name: 'get_weather' },
          id: 'call_1',
          type: 'function',
        }],
      },
      { content: 'sunny', role: 'tool', tool_call_id: 'call_1' },
      { content: 'thanks', role: 'user' },
    ])
  })

  it('never sends empty tool output', () => {
    expect(normalizeInput({
      input: [{
        content: [
          { callId: 'call_1', output: '', type: 'tool-result' },
          { callId: 'call_2', output: [], type: 'tool-result' },
          { callId: 'call_3', output: [{ text: 'ok', type: 'text' }], type: 'tool-result' },
        ],
        role: 'user',
      }],
    }, source)).toEqual([
      { content: '(no output)', role: 'tool', tool_call_id: 'call_1' },
      { content: '(no output)', role: 'tool', tool_call_id: 'call_2' },
      { content: 'ok', role: 'tool', tool_call_id: 'call_3' },
    ])
  })

  it('moves tool result images to a user message after the tool messages', () => {
    expect(normalizeInput({
      input: [{
        content: [
          {
            callId: 'call_1',
            output: [
              { text: 'Took a screenshot.', type: 'text' },
              { data: 'data:image/png;base64,aGVsbG8=', type: 'image' },
            ],
            type: 'tool-result',
          },
          { callId: 'call_2', output: [{ data: 'https://example.com/cat.png', detail: 'low', type: 'image' }], type: 'tool-result' },
          { callId: 'call_3', output: 'done', type: 'tool-result' },
          { text: 'Describe them.', type: 'text' },
        ],
        role: 'user',
      }],
    }, source)).toEqual([
      { content: 'Took a screenshot.', role: 'tool', tool_call_id: 'call_1' },
      { content: '(see attached image)', role: 'tool', tool_call_id: 'call_2' },
      { content: 'done', role: 'tool', tool_call_id: 'call_3' },
      {
        content: [
          { text: 'Attached image(s) from tool result:', type: 'text' },
          { image_url: { url: 'data:image/png;base64,aGVsbG8=' }, type: 'image_url' },
          { image_url: { detail: 'low', url: 'https://example.com/cat.png' }, type: 'image_url' },
          { text: 'Describe them.', type: 'text' },
        ],
        role: 'user',
      },
    ])
  })

  it('sends portable reasoning from another source without its metadata', () => {
    expect(normalizeInput({
      input: [{
        content: [
          {
            content: [{ text: 'Plan.', type: 'summary' }, { text: 'Think', type: 'text' }],
            providerMetadata: { chat: { reasoning_details: [{ text: 'Think', type: 'reasoning.text' }], reasoning_field: 'reasoning' } },
            type: 'reasoning',
          },
          { text: 'Done', type: 'text' },
        ],
        role: 'assistant',
        source: 'https://example.com/v1/messages',
      }],
    }, source)).toEqual([{
      content: 'Done',
      reasoning_content: 'Plan.\n\nThink',
      role: 'assistant',
    }])
  })

  it('joins reasoning content with blank lines and sends no empty reasoning', () => {
    expect(normalizeInput({
      input: [{
        content: [
          { content: [{ text: 'First.', type: 'summary' }, { text: 'Second.', type: 'summary' }], type: 'reasoning' },
          { content: [], providerMetadata: { messages: { redactedData: 'opaque' } }, type: 'reasoning' },
          { text: 'Done', type: 'text' },
        ],
        role: 'assistant',
      }, {
        content: [{ content: [], type: 'reasoning' }, { text: 'Again', type: 'text' }],
        role: 'assistant',
      }],
    }, source)).toEqual([
      { content: 'Done', reasoning_content: 'First.\n\nSecond.', role: 'assistant' },
      { content: 'Again', role: 'assistant' },
    ])
  })

  it('replays reasoning under the captured field name', () => {
    expect(normalizeInput({
      input: [{
        content: [
          {
            content: [{ text: 'Think', type: 'text' }],
            providerMetadata: { chat: { reasoning_field: 'reasoning' } },
            type: 'reasoning',
          },
          { text: 'Done', type: 'text' },
        ],
        role: 'assistant',
        source,
      }],
    }, source)).toEqual([{
      content: 'Done',
      reasoning: 'Think',
      role: 'assistant',
    }])

    expect(normalizeInput({
      input: [{
        content: [{ content: [{ text: 'Think', type: 'text' }], type: 'reasoning' }],
        role: 'assistant',
      }],
    }, source)).toEqual([{
      content: '',
      reasoning_content: 'Think',
      role: 'assistant',
    }])
  })

  it('replays reasoning_details unchanged next to the reasoning text', () => {
    const details = [
      { signature: 'sig_1', text: 'Think', type: 'reasoning.text' },
      { data: 'enc_1', id: 'rs_1', type: 'reasoning.encrypted' },
    ]
    expect(normalizeInput({
      input: [{
        content: [
          {
            content: [{ text: 'Think', type: 'text' }],
            providerMetadata: { chat: { reasoning_details: details, reasoning_field: 'reasoning' } },
            type: 'reasoning',
          },
          { arguments: '{}', callId: 'call_1', id: 'call_1', name: 'lookup', type: 'tool-call' },
        ],
        role: 'assistant',
        source,
      }],
    }, source)).toEqual([{
      content: '',
      reasoning: 'Think',
      reasoning_details: details,
      role: 'assistant',
      tool_calls: [{ function: { arguments: '{}', name: 'lookup' }, id: 'call_1', type: 'function' }],
    }])
  })

  it('maps image parts to image_url blocks', () => {
    expect(normalizeInput({
      input: [{
        content: [
          { data: 'https://example.com/cat.png', type: 'image' },
          { data: 'data:image/png;base64,aGVsbG8=', type: 'image' },
        ],
        role: 'user',
      }],
    }, source)).toEqual([{
      content: [
        { image_url: { url: 'https://example.com/cat.png' }, type: 'image_url' },
        { image_url: { url: 'data:image/png;base64,aGVsbG8=' }, type: 'image_url' },
      ],
      role: 'user',
    }])
  })

  it('passes image detail through to image_url blocks', () => {
    expect(normalizeInput({
      input: [{
        content: [
          { data: 'https://example.com/cat.png', detail: 'low', type: 'image' },
          { data: 'data:image/png;base64,aGVsbG8=', detail: 'high', type: 'image' },
        ],
        role: 'user',
      }],
    }, source)).toEqual([{
      content: [
        { image_url: { detail: 'low', url: 'https://example.com/cat.png' }, type: 'image_url' },
        { image_url: { detail: 'high', url: 'data:image/png;base64,aGVsbG8=' }, type: 'image_url' },
      ],
      role: 'user',
    }])
  })

  it('passes file filename through to file blocks', () => {
    expect(normalizeInput({
      input: [{
        content: [
          { data: 'data:application/pdf;base64,JVBERi0xLjc=', filename: 'report.pdf', type: 'file' },
        ],
        role: 'user',
      }],
    }, source)).toEqual([{
      content: [
        { file: { file_data: 'data:application/pdf;base64,JVBERi0xLjc=', filename: 'report.pdf' }, type: 'file' },
      ],
      role: 'user',
    }])
  })

  it('rejects non-URL image data with an invalid-input error', () => {
    const call = () => normalizeInput({
      input: [{ content: [{ data: 'not a url', type: 'image' }], role: 'user' }],
    }, source)

    expect(call).toThrow(XSAIError)
    expect(call).toThrow(expect.objectContaining({
      code: 'invalid-input',
      message: 'Image part data must be a URL or a base64 data: URL',
    }))
  })
})
