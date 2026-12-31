import type { FinishReason, StepStatus, Usage } from '@xsai/text'
import type { EventBuilder } from '@xsai/text/internal'

import type { ChatChunk, ChatDelta, ChatReasoningDetail, ChatUsage } from '../types'

import { XSAIError } from '@xsai/shared'
import { WireEventStream } from '@xsai/text/internal'

const mapFinish = (reason: string, refusal: boolean): { reason?: FinishReason, status: Exclude<StepStatus, 'failed'> } => {
  switch (reason) {
    case 'content_filter':
      return { reason: 'content-filter', status: 'incomplete' }
    case 'length':
    case 'max_output_tokens':
    case 'max_tokens':
      return { reason: 'length', status: 'incomplete' }
    case 'stop':
      return { reason: refusal ? 'refusal' : 'stop', status: 'completed' }
    case 'tool_calls':
      return { reason: 'tool-calls', status: 'completed' }
    default:
      return { reason, status: 'completed' }
  }
}

const normalizeUsage = (usage: ChatUsage): Usage => {
  const input = usage.prompt_tokens ?? 0
  const output = usage.completion_tokens ?? 0
  return {
    cacheReadInputTokens: usage.prompt_tokens_details?.cached_tokens ?? usage.prompt_cache_hit_tokens,
    inputTokens: input,
    outputTokens: output,
    reasoningTokens: usage.completion_tokens_details?.reasoning_tokens,
    totalTokens: usage.total_tokens ?? input + output,
  }
}

/**
 * Streamed `reasoning_details` arrive in fragments. Consecutive text fragments merge until one is
 * signed and consecutive summaries merge; other entries stay separate.
 */
const appendReasoningDetail = (details: ChatReasoningDetail[], { signature, summary, text, ...detail }: ChatReasoningDetail): void => {
  const last = details.at(-1)
  if (last?.type === detail.type && (detail.type === 'reasoning.summary' || (detail.type === 'reasoning.text' && last.signature == null))) {
    last.summary = summary == null ? last.summary : (last.summary ?? '') + summary
    last.text = text == null ? last.text : (last.text ?? '') + text
    last.signature ??= signature
    return
  }
  details.push({ ...detail, signature, summary, text })
}

/** A single `reasoning_details` object (AiHubMix) streams its string fields in fragments. */
const mergeReasoningDetail = (detail: ChatReasoningDetail, fragment: ChatReasoningDetail): void => {
  for (const [key, value] of Object.entries(fragment)) {
    const last = detail[key]
    detail[key] = key !== 'type' && typeof last === 'string' && typeof value === 'string' ? last + value : value
  }
}

export class ChatEventStream extends WireEventStream<ChatChunk> {
  // Preserve the wire field for assistant-message replay.
  private hasRefusal = false
  private reasoningDetail?: ChatReasoningDetail
  private readonly reasoningDetails: ChatReasoningDetail[] = []
  private reasoningField?: 'reasoning' | 'reasoning_content'
  private readonly toolIndexes = new Map<string, number>()

  constructor(source: string, includeRawEvents = false) {
    super((chunk, builder) => {
      if (chunk.error != null) {
        builder.fail(new XSAIError('model-error', chunk.error.message, {
          cause: chunk.error,
        }))
        return
      }

      builder.meta({ model: chunk.model })
      if (chunk.usage != null)
        builder.meta({ usage: normalizeUsage(chunk.usage) })

      for (const choice of chunk.choices ?? []) {
        if (choice.index !== 0)
          continue

        if (choice.delta != null)
          this.onDelta(builder, choice.delta)

        if (choice.finish_reason != null && choice.finish_reason !== '') {
          this.endReasoning(builder)
          const finish = mapFinish(choice.finish_reason, this.hasRefusal)
          builder.done(finish.status, finish.reason)
        }
      }
    }, source, includeRawEvents)
  }

  private endReasoning(builder: EventBuilder): void {
    const details = this.reasoningDetail ?? (this.reasoningDetails.length === 0 ? undefined : this.reasoningDetails)
    if (this.reasoningField == null && details == null)
      return
    builder.end('reasoning', { providerMetadata: { chat: {
      reasoning_details: details,
      reasoning_field: this.reasoningField,
    } } })
  }

  private onDelta(builder: EventBuilder, delta: ChatDelta): void {
    const reasoning = delta.reasoning_content ?? delta.reasoning
    if (reasoning != null && reasoning !== '') {
      this.reasoningField ??= delta.reasoning_content != null ? 'reasoning_content' : 'reasoning'
      builder.start('reasoning', 'reasoning')
      builder.delta('reasoning', reasoning)
    }

    // Visible text also arrives in `reasoning`; details are kept for replay only.
    if (Array.isArray(delta.reasoning_details)) {
      for (const detail of delta.reasoning_details) {
        builder.start('reasoning', 'reasoning')
        appendReasoningDetail(this.reasoningDetails, detail)
      }
    }
    else if (delta.reasoning_details != null) {
      builder.start('reasoning', 'reasoning')
      this.reasoningDetail ??= { type: delta.reasoning_details.type }
      mergeReasoningDetail(this.reasoningDetail, delta.reasoning_details)
    }

    const content = delta.content ?? ''
    if (content !== '') {
      builder.start('text', 'text')
      builder.delta('text', content)
    }

    const refusal = delta.refusal ?? ''
    if (refusal !== '') {
      this.hasRefusal = true
      builder.start('refusal', 'refusal')
      builder.delta('refusal', refusal)
    }

    for (const call of delta.tool_calls ?? []) {
      const key = call.index != null
        ? `tool:${call.index}`
        : (call.id ? `tool:id:${call.id}` : (this.lastToolKey ?? 'tool:0'))
      this.lastToolKey = key
      builder.start(key, 'tool-call', { fallbackId: `call_${call.index ?? 0}` })
      builder.delta(key, call.function?.arguments ?? '', { callId: call.id, name: call.function?.name })
    }
  }

  private toolIndex(id?: null | string): number {
    if (id == null || id === '')
      return Math.max(this.toolIndexes.size - 1, 0)
    const index = this.toolIndexes.get(id) ?? this.toolIndexes.size
    this.toolIndexes.set(id, index)
    return index
  }
}
