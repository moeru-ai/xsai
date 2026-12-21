import type { Fetch } from '@xsai/shared'

import { describe, expect, it, vi } from 'vitest'

import { responses } from '../src'

describe('@xsai-ext/responses headers', () => {
  it('forwards Headers instance and overrides defaults without duplicate keys', async () => {
    let capturedHeaders: Record<string, string> | undefined
    const fetch = vi.fn<Fetch>(async (_input, init) => {
      capturedHeaders = init.headers as Record<string, string>

      const sse = [
        'event: response.completed',
        'data: {"type":"response.completed","sequence_number":0,"response":{"id":"resp_1","object":"response","created_at":0,"status":"completed","error":null,"incomplete_details":null,"instructions":null,"max_output_tokens":null,"model":"gpt-4o","output":[],"parallel_tool_calls":true,"previous_response_id":null,"reasoning":null,"temperature":null,"text":{"format":{"type":"text"}},"tool_choice":"auto","tools":[],"top_p":null,"truncation":"disabled","usage":null,"metadata":{}}}',
        '',
        '',
      ].join('\n')

      return new Response(sse, {
        headers: { 'Content-Type': 'text/event-stream' },
      })
    })

    const { steps } = responses({
      apiKey: 'sk-default',
      baseURL: 'https://example.com/v1/',
      fetch,
      headers: new Headers({
        'Authorization': 'Custom token',
        'Content-Type': 'application/vnd.custom+json',
        'X-Custom': 'ok',
      }),
      input: 'Hello',
      model: 'gpt-4o',
    })

    await steps

    expect(capturedHeaders).toBeDefined()
    expect(Object.keys(capturedHeaders!).filter(key => key.toLowerCase() === 'authorization')).toHaveLength(1)
    expect(Object.keys(capturedHeaders!).filter(key => key.toLowerCase() === 'content-type')).toHaveLength(1)

    const resolved = new Headers(capturedHeaders)
    expect(resolved.get('authorization')).toBe('Custom token')
    expect(resolved.get('content-type')).toBe('application/vnd.custom+json')
    expect(resolved.get('x-custom')).toBe('ok')
  })
})
