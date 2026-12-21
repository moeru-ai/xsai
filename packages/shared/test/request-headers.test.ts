import type { Fetch } from '../src'

import { describe, expect, it, vi } from 'vitest'

import { postJSON, requestHeaders } from '../src'

describe('@xsai/shared requestHeaders', () => {
  it('sets Authorization header when apiKey is provided', () => {
    expect(requestHeaders(undefined, 'sk-test')).toEqual({
      Authorization: 'Bearer sk-test',
    })
  })

  it('omits Authorization header when apiKey is undefined', () => {
    expect(requestHeaders()).toEqual({})
  })

  it('preserves custom headers passed as a Headers instance', () => {
    const headers = new Headers({
      'X-Custom': 'foo',
      'X-Trace-Id': 'abc-123',
    })

    expect(requestHeaders(headers, 'sk-test')).toEqual({
      'Authorization': 'Bearer sk-test',
      'x-custom': 'foo',
      'x-trace-id': 'abc-123',
    })
  })

  it('overrides Authorization case-insensitively when passed via Headers without duplicate keys', () => {
    const headers = new Headers({
      'Authorization': 'Custom token',
      'X-Custom': 'foo',
    })

    const result = requestHeaders(headers, 'sk-default')

    expect(Object.keys(result).filter(key => key.toLowerCase() === 'authorization')).toHaveLength(1)
    expect(new Headers(result).get('authorization')).toBe('Custom token')
    expect(new Headers(result).get('x-custom')).toBe('foo')
  })

  it('overrides Authorization case-insensitively when passed via plain object without duplicate keys', () => {
    const result = requestHeaders({
      'authorization': 'Custom token',
      'X-Custom': 'foo',
    }, 'sk-default')

    expect(Object.keys(result).filter(key => key.toLowerCase() === 'authorization')).toHaveLength(1)
    expect(new Headers(result).get('authorization')).toBe('Custom token')
    expect(result['X-Custom']).toBe('foo')
  })

  it('drops undefined values from plain object headers', () => {
    const headers: Record<string, string> = { 'X-Keep': '1' }
    Object.assign(headers, {
      'authorization': undefined,
      'X-Omit': undefined,
    })

    expect(requestHeaders(headers, 'sk-default')).toEqual({
      'X-Keep': '1',
    })
  })

  it('supports cross-realm Headers-like objects', () => {
    const backing = new Headers({
      'Authorization': 'Custom cross-realm',
      'X-Custom': 'bar',
    })
    const crossRealmHeaders: Headers = {
      append: backing.append.bind(backing),
      delete: backing.delete.bind(backing),
      entries: backing.entries.bind(backing),
      forEach: backing.forEach.bind(backing),
      get: backing.get.bind(backing),
      getSetCookie: backing.getSetCookie.bind(backing),
      has: backing.has.bind(backing),
      keys: backing.keys.bind(backing),
      set: backing.set.bind(backing),
      [Symbol.iterator]: backing[Symbol.iterator].bind(backing),
      values: backing.values.bind(backing),
    }

    expect(crossRealmHeaders).not.toBeInstanceOf(Headers)

    const result = requestHeaders(crossRealmHeaders, 'sk-default')

    expect(Object.keys(result).filter(key => key.toLowerCase() === 'authorization')).toHaveLength(1)
    expect(new Headers(result).get('authorization')).toBe('Custom cross-realm')
    expect(new Headers(result).get('x-custom')).toBe('bar')
  })
})

describe('@xsai/shared postJSON headers', () => {
  it('merges default Content-Type and Authorization with a Headers instance', async () => {
    let capturedHeaders: RequestInit['headers']
    const fetch = vi.fn<Fetch>(async (_input, init) => {
      capturedHeaders = init.headers
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      })
    })

    await postJSON('chat/completions', {
      apiKey: 'sk-test',
      baseURL: 'https://example.com/v1/',
      fetch,
      headers: new Headers({ 'X-Custom': '1' }),
      model: 'gpt-4o',
    })

    expect(capturedHeaders).toEqual({
      'Authorization': 'Bearer sk-test',
      'Content-Type': 'application/json',
      'x-custom': '1',
    })
  })

  it('overrides Content-Type and Authorization from a Headers instance without duplicates', async () => {
    let capturedHeaders: Record<string, string> | undefined
    const fetch = vi.fn<Fetch>(async (_input, init) => {
      capturedHeaders = init.headers as Record<string, string>
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      })
    })

    await postJSON('chat/completions', {
      apiKey: 'sk-default',
      baseURL: 'https://example.com/v1/',
      fetch,
      headers: new Headers({
        'Authorization': 'Custom token',
        'Content-Type': 'application/vnd.custom+json',
        'X-Trace': '1',
      }),
      model: 'gpt-4o',
    })

    expect(capturedHeaders).toBeDefined()
    expect(Object.keys(capturedHeaders!).filter(key => key.toLowerCase() === 'authorization')).toHaveLength(1)
    expect(Object.keys(capturedHeaders!).filter(key => key.toLowerCase() === 'content-type')).toHaveLength(1)

    const resolved = new Headers(capturedHeaders)
    expect(resolved.get('authorization')).toBe('Custom token')
    expect(resolved.get('content-type')).toBe('application/vnd.custom+json')
    expect(resolved.get('x-trace')).toBe('1')
  })

  it('overrides Content-Type and Authorization case-insensitively from a plain object without duplicates', async () => {
    let capturedHeaders: Record<string, string> | undefined
    const fetch = vi.fn<Fetch>(async (_input, init) => {
      capturedHeaders = init.headers as Record<string, string>
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      })
    })

    await postJSON('chat/completions', {
      apiKey: 'sk-default',
      baseURL: 'https://example.com/v1/',
      fetch,
      headers: {
        'authorization': 'Custom token',
        'content-type': 'application/vnd.custom+json',
        'X-Custom': 'ok',
      },
      model: 'gpt-4o',
    })

    expect(capturedHeaders).toBeDefined()
    expect(Object.keys(capturedHeaders!).filter(key => key.toLowerCase() === 'authorization')).toHaveLength(1)
    expect(Object.keys(capturedHeaders!).filter(key => key.toLowerCase() === 'content-type')).toHaveLength(1)

    const resolved = new Headers(capturedHeaders)
    expect(resolved.get('authorization')).toBe('Custom token')
    expect(resolved.get('content-type')).toBe('application/vnd.custom+json')
    expect(resolved.get('x-custom')).toBe('ok')
  })
})
