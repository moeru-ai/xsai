import type { FinishReason, StepStatus, Usage } from '@xsai/text'
import type { EventBuilder } from '@xsai/text/internal'

import type { Candidate, GenerateContentErrorChunk, GenerateContentResponse, Part, UsageMetadata } from '../types'
import type { GenerateContentGroundingMetadata, GenerateContentPartMetadata } from '../types/provider-metadata'

import { XSAIError } from '@xsai/shared'
import { WireEventStream } from '@xsai/text/internal'

type Chunk = GenerateContentErrorChunk | GenerateContentResponse

/** https://ai.google.dev/api/generate-content#FinishReason */
const mapFinish = (reason: string): { reason?: FinishReason, status: Exclude<StepStatus, 'failed'> } => {
  switch (reason) {
    case 'BLOCKLIST':
    case 'IMAGE_SAFETY':
    case 'LANGUAGE':
    case 'PROHIBITED_CONTENT':
    case 'RECITATION':
    case 'SAFETY':
    case 'SPII':
      return { reason: 'content-filter', status: 'incomplete' }
    case 'FINISH_REASON_UNSPECIFIED':
      return { status: 'completed' }
    case 'MAX_TOKENS':
      return { reason: 'length', status: 'incomplete' }
    case 'STOP':
      return { reason: 'stop', status: 'completed' }
    // A malformed call, too many tool calls, or a missing thought signature: the answer did not finish.
    default:
      return { reason, status: 'incomplete' }
  }
}

/**
 * `promptTokenCount` includes cached tokens. `candidatesTokenCount` does not include thoughts.
 * https://ai.google.dev/api/generate-content#UsageMetadata
 */
const normalizeUsage = (usage: UsageMetadata): Usage => {
  const input = (usage.promptTokenCount ?? 0) + (usage.toolUsePromptTokenCount ?? 0)
  const output = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0)
  return {
    cacheReadInputTokens: usage.cachedContentTokenCount,
    inputTokens: input,
    outputTokens: output,
    reasoningTokens: usage.thoughtsTokenCount,
    totalTokens: usage.totalTokenCount ?? input + output,
  }
}

interface OpenPart {
  key: number
  kind: 'reasoning' | 'text'
}

/**
 * Maps `streamGenerateContent?alt=sse` chunks to text events.
 *
 * Each chunk carries a slice of the candidate's parts. Consecutive text slices of the same kind join into one part.
 * The last text part stays open until the candidate finishes, because the grounding of the answer arrives with the
 * last chunk.
 */
export class GenerateContentEventStream extends WireEventStream<Chunk> {
  private current?: OpenPart
  private grounding?: GenerateContentGroundingMetadata
  private lastText?: number
  private nextKey = 0
  private readonly signatures = new Map<number, string>()

  constructor(source: string, includeRawEvents = false) {
    super((chunk, builder) => {
      if ('error' in chunk) {
        builder.fail(new XSAIError('model-error', chunk.error.message, { cause: chunk.error }))
        return
      }

      builder.meta({ model: chunk.modelVersion })
      if (chunk.usageMetadata != null)
        builder.meta({ usage: normalizeUsage(chunk.usageMetadata) })

      const candidate = chunk.candidates?.[0]
      if (candidate == null) {
        if (chunk.promptFeedback?.blockReason != null)
          builder.done('incomplete', 'content-filter')
        return
      }

      this.onCandidate(builder, candidate)
    }, source, includeRawEvents)
  }

  private closeCurrent(builder: EventBuilder): void {
    const current = this.current
    this.current = undefined
    if (current == null)
      return
    if (current.kind === 'text') {
      this.lastText = current.key
      return
    }
    this.endPart(builder, current.key)
  }

  /** Ends the last text part. Only the final call, when the candidate finishes, gives it the grounding. */
  private closeLastText(builder: EventBuilder, groundingMetadata?: GenerateContentGroundingMetadata): void {
    if (this.lastText == null)
      return
    const key = this.lastText
    this.lastText = undefined
    this.endPart(builder, key, groundingMetadata)
  }

  private endPart(builder: EventBuilder, key: number, groundingMetadata?: GenerateContentGroundingMetadata): void {
    const signature = this.signatures.get(key)
    this.signatures.delete(key)
    const metadata: GenerateContentPartMetadata = {
      ...(groundingMetadata == null ? {} : { groundingMetadata }),
      ...(signature == null ? {} : { thoughtSignature: signature }),
    }
    builder.end(key, Object.keys(metadata).length === 0 ? {} : { providerMetadata: { generateContent: metadata } })
  }

  private onCandidate(builder: EventBuilder, candidate: Candidate): void {
    for (const part of candidate.content?.parts ?? [])
      this.onPart(builder, part)

    if (candidate.groundingMetadata != null)
      this.grounding = candidate.groundingMetadata

    if (candidate.finishReason == null)
      return

    this.closeCurrent(builder)
    this.closeLastText(builder, this.grounding)
    const finish = mapFinish(candidate.finishReason)
    builder.done(finish.status, finish.reason)
  }

  private onPart(builder: EventBuilder, part: Part): void {
    if (typeof part.text === 'string') {
      this.onText(builder, part.text, part.thought === true ? 'reasoning' : 'text', part.thoughtSignature)
      return
    }

    this.closeCurrent(builder)
    const key = this.nextKey++
    if (part.thoughtSignature != null)
      this.signatures.set(key, part.thoughtSignature)

    if (part.functionCall != null) {
      builder.start(key, 'tool-call', { callId: part.functionCall.id, fallbackId: `call_${key}`, name: part.functionCall.name })
      builder.delta(key, JSON.stringify(part.functionCall.args ?? {}))
      this.endPart(builder, key)
      return
    }

    // Built-in tool calls and results, code, and media stay native. A replay to the same endpoint sends them back as they came.
    builder.start(key, 'provider')
    this.signatures.delete(key)
    builder.end(key, { content: { type: 'provider', value: part } })
  }

  private onText(builder: EventBuilder, text: string, kind: OpenPart['kind'], signature: string | undefined): void {
    // The wire can send an empty text part that carries only the signature of the answer.
    if (text === '' && signature == null)
      return

    if (this.current?.kind !== kind) {
      this.closeCurrent(builder)
      if (kind === 'text')
        this.closeLastText(builder)
      const key = this.nextKey++
      builder.start(key, kind)
      this.current = { key, kind }
    }

    builder.delta(this.current.key, text)
    if (signature != null)
      this.signatures.set(this.current.key, signature)
  }
}
