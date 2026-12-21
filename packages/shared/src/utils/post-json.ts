import type { CommonRequestOptions, WithUnknown } from '../types'

import { requestBody } from './request-body'
import { mergeHeaders } from './request-headers'
import { requestURL } from './request-url'
import { responseCatch } from './response-catch'

export const postJSON = async (path: string, options: WithUnknown<CommonRequestOptions>) =>
  (options.fetch ?? globalThis.fetch)(requestURL(path, options.baseURL), {
    body: requestBody(options),
    headers: mergeHeaders(
      {
        'Authorization': options.apiKey !== undefined ? `Bearer ${options.apiKey}` : undefined,
        'Content-Type': 'application/json',
      },
      options.headers,
    ),
    method: 'POST',
    signal: options.abortSignal,
  }).then(responseCatch)
