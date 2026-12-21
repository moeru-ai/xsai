import { describe, expect, it } from 'vitest'

import { nvidia } from '../src'
import { createOpenRouter } from '../src/create'

describe('@xsai-ext/providers', () => {
  it('nvidia', () => {
    const model = 'openai/gpt-oss-120b'
    const result = nvidia.chat(model)

    expect(result.apiKey).toBe('')
    expect(result.baseURL).toBe('https://integrate.api.nvidia.com/v1')
    expect(result.model).toBe(model)
  })

  it('openrouter preserves Headers instance in extraHeaders', () => {
    const openrouter = createOpenRouter('sk-test')
    const result = openrouter.chat('openai/gpt-4o', {
      extraHeaders: new Headers({
        'HTTP-Referer': 'https://example.com',
        'X-Title': 'Example App',
      }),
    })

    expect(result.headers).toEqual({
      'http-referer': 'https://example.com',
      'x-title': 'Example App',
    })
  })

  it('openrouter preserves plain object extraHeaders', () => {
    const openrouter = createOpenRouter('sk-test')
    const result = openrouter.chat('openai/gpt-4o', {
      extraHeaders: {
        'HTTP-Referer': 'https://example.com',
        'X-Title': 'Example App',
      },
    })

    expect(result.headers).toEqual({
      'HTTP-Referer': 'https://example.com',
      'X-Title': 'Example App',
    })
  })
})
