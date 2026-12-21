import type { CommonRequestOptions } from '../types'

type HeaderSource = CommonRequestOptions['headers'] | Record<string, string | undefined>

const isHeaders = (headers: HeaderSource): headers is Headers =>
  headers instanceof Headers
  || (typeof (headers as Partial<Headers>).entries === 'function' && typeof (headers as Partial<Headers>).get === 'function')

const headerEntries = (headers?: HeaderSource): [string, string | undefined][] => {
  if (headers == null)
    return []

  if (isHeaders(headers))
    return Array.from(headers.entries())

  return Object.entries(headers)
}

export const mergeHeaders = (...sources: (HeaderSource | undefined)[]): Record<string, string> => {
  const merged = new Map<string, [string, string]>()

  for (const source of sources) {
    for (const [key, value] of headerEntries(source)) {
      const normalizedKey = key.toLowerCase()
      if (value === undefined)
        merged.delete(normalizedKey)
      else
        merged.set(normalizedKey, [key, value])
    }
  }

  return Object.fromEntries(merged.values())
}

export const requestHeaders = (
  headers?: CommonRequestOptions['headers'],
  apiKey?: CommonRequestOptions['apiKey'],
): Record<string, string> => mergeHeaders(
  apiKey !== undefined ? { Authorization: `Bearer ${apiKey}` } : undefined,
  headers,
)
