import type { HttpOptions } from '../types'

import { HttpError, XSAIError } from './error'

export interface SendRequestOptions {
  body?: FormData | Record<string, unknown>
  /** Set after the other headers. A name here replaces the same header in any letter case. */
  extraHeaders?: Record<string, string | undefined>
  headers?: Record<string, string | undefined>
  method?: 'GET' | 'POST'
  path: string
  signal?: AbortSignal
}

export const requestURL = (path: string, baseURL: string | URL) => {
  const base = new URL(baseURL)
  const pathname = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`
  const url = new URL(path, `${base.origin}${pathname}`)
  if (url.origin === base.origin) {
    for (const [key, value] of base.searchParams) {
      if (!url.searchParams.has(key))
        url.searchParams.set(key, value)
    }
  }
  return url
}

export const sendRequest = async (options: SendRequestOptions, httpOptions: Omit<HttpOptions, 'model'>): Promise<Response & { body: NonNullable<Response['body']> }> => {
  const url = requestURL(httpOptions.path ?? options.path, httpOptions.baseURL)
  const headers = options.headers ?? {
    ...httpOptions.headers,
    'Authorization': httpOptions.apiKey != null && httpOptions.apiKey !== '' ? `Bearer ${httpOptions.apiKey}` : httpOptions.headers?.Authorization,
    'Content-Type': options.body instanceof FormData ? undefined : options.body == null ? httpOptions.headers?.['Content-Type'] : 'application/json',
  }

  const responseCatch = async (res: Response): Promise<Response & { body: NonNullable<Response['body']> }> => {
    if (!res.ok)
      throw new HttpError({ body: await res.text(), headers: res.headers, status: res.status })

    if (res.body == null)
      throw new XSAIError('invalid-response', 'Response body is empty')

    return res as Response & { body: NonNullable<Response['body']> }
  }

  const requestCatch = (cause: unknown): never => {
    options.signal?.throwIfAborted()
    throw new XSAIError('network-error', `request to ${url.toString()} failed`, {
      cause: cause ?? new Error('fetch rejected without a reason'),
    })
  }

  const requestHeaders = new Headers()
  for (const [name, value] of [...Object.entries(headers), ...Object.entries(options.extraHeaders ?? {})]) {
    if (value !== undefined && (!(options.body instanceof FormData) || name.toLowerCase() !== 'content-type'))
      requestHeaders.set(name, value)
  }

  const request = new Request(url, {
    body: options.body == null ? undefined : options.body instanceof FormData ? options.body : JSON.stringify({ ...options.body, ...httpOptions.extraBody }),
    headers: requestHeaders,
    method: options.method ?? 'POST',
    signal: options.signal,
  })

  return (httpOptions.fetch ?? fetch)(request)
    .then(responseCatch, requestCatch)
}
