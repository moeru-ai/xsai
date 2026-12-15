import type { Promisable } from '@xsai/shared'

import type { Tool } from '../tool'
import type { UnresolvedSchema } from '../utils/schema'
import type { Message } from './message'
import type { TextEvent } from './text-event'

export type LanguageModel = (options: LanguageModelOptions) => Promisable<ReadableStream<TextEvent>>

export interface LanguageModelOptions {
  /**
   * Request headers for this call. The HTTP adapters set them after their own headers, so they can replace
   * the authentication header. A model that does not send an HTTP request ignores them.
   */
  headers?: Record<string, string | undefined>
  includeRawEvents?: boolean
  input: Message[] | string
  instructions?: string
  maxOutputTokens?: number
  /** Strict structured-output schema. */
  outputFormat?: UnresolvedSchema
  parallelToolCalls?: boolean
  providerOptions?: LanguageModelProviderOptions
  /** Qualitative reasoning effort; provider-specific knobs stay in `providerOptions`. */
  reasoningEffort?: 'high' | 'low' | 'max' | 'medium' | 'none' | 'xhigh' | (string & {})
  serviceTier?: 'auto' | 'default' | 'flex' | 'priority' | 'standard_only' | (string & {})
  signal?: AbortSignal
  stopSequences?: readonly string[]
  temperature?: number
  toolChoice?: ToolChoice
  tools?: Tool[]
  topP?: number
}

export interface LanguageModelProviderOptions {}

export type ToolChoice = 'auto' | 'none' | 'required' | { name: string }
