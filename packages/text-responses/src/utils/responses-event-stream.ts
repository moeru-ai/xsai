import type { AssistantMessageContent, FinishReason, ReasoningPart, ReasoningPartContent, StepStatus, ToolCallPart, Usage } from '@xsai/text'
import type { EventBuilder, PartKey, PartStartInit } from '@xsai/text/internal'

import type * as Responses from '../generated'

import { XSAIError } from '@xsai/shared'
import { WireEventStream } from '@xsai/text/internal'

// OpenAI uses top-level error fields; the generated OpenResponses schema nests them.
type OpenAIErrorStreamingEvent = Omit<Responses.ErrorStreamingEvent, 'error'> & Pick<Responses.ErrorPayload, 'code' | 'message' | 'param'>

// The generated schema misses these official reasoning_text events.
type ReasoningTextDeltaEvent = Omit<Responses.ResponseReasoningDeltaStreamingEvent, 'type'> & {
  type: 'response.reasoning_text.delta'
}

type ReasoningTextDoneEvent = Omit<Responses.ResponseReasoningDoneStreamingEvent, 'type'> & {
  type: 'response.reasoning_text.done'
}

// ChatGPT can end with response.done and omit the final output or status.
interface ResponseDoneEvent {
  response: Partial<Responses.ResponseResource>
  type: 'response.done'
}

type ResponsesEvent
  = | OpenAIErrorStreamingEvent
    | ReasoningTextDeltaEvent
    | ReasoningTextDoneEvent
    | ResponseDoneEvent
    | Responses.ErrorStreamingEvent
    | Responses.ResponseCompletedStreamingEvent
    | Responses.ResponseContentPartAddedStreamingEvent
    | Responses.ResponseContentPartDoneStreamingEvent
    | Responses.ResponseCreatedStreamingEvent
    | Responses.ResponseFailedStreamingEvent
    | Responses.ResponseFunctionCallArgumentsDeltaStreamingEvent
    | Responses.ResponseFunctionCallArgumentsDoneStreamingEvent
    | Responses.ResponseIncompleteStreamingEvent
    | Responses.ResponseInProgressStreamingEvent
    | Responses.ResponseOutputItemAddedStreamingEvent
    | Responses.ResponseOutputItemDoneStreamingEvent
    | Responses.ResponseOutputTextDeltaStreamingEvent
    | Responses.ResponseOutputTextDoneStreamingEvent
    | Responses.ResponseQueuedStreamingEvent
    | Responses.ResponseReasoningDeltaStreamingEvent
    | Responses.ResponseReasoningDoneStreamingEvent
    | Responses.ResponseReasoningSummaryDeltaStreamingEvent
    | Responses.ResponseReasoningSummaryDoneStreamingEvent
    | Responses.ResponseReasoningSummaryPartAddedStreamingEvent
    | Responses.ResponseReasoningSummaryPartDoneStreamingEvent
    | Responses.ResponseRefusalDeltaStreamingEvent
    | Responses.ResponseRefusalDoneStreamingEvent

const normalizeUsage = (usage: Responses.Usage): Usage => ({
  cacheReadInputTokens: usage.input_tokens_details?.cached_tokens,
  inputTokens: usage.input_tokens,
  outputTokens: usage.output_tokens,
  reasoningTokens: usage.output_tokens_details?.reasoning_tokens,
  totalTokens: usage.total_tokens,
})

const normalizeToolCall = (item: Responses.FunctionCall): ToolCallPart => ({
  arguments: item.arguments,
  callId: item.call_id,
  id: item.id,
  name: item.name,
  type: 'tool-call',
})

type MessageContent = Extract<Responses.ItemField, { type: 'message' }>['content'][number]

const contentPartKey = (outputIndex: number, contentIndex: number): PartKey => `${outputIndex}:${contentIndex}`

const normalizeContentPart = (part: MessageContent): AssistantMessageContent | undefined => {
  if (part.type === 'refusal')
    return { refusal: part.refusal, type: 'refusal' }
  if (part.type === 'output_text') {
    const citations = part.annotations
    return {
      ...(citations?.length ? { providerMetadata: { responses: { citations } } } : {}),
      text: part.text,
      type: 'text',
    }
  }
  return undefined
}

const normalizeReasoningPart = (item: Extract<Responses.ItemField, { type: 'reasoning' }>): ReasoningPart => {
  const reasoningContent: ReasoningPartContent[] = [
    ...(item.summary ?? []).flatMap((part): ReasoningPartContent[] =>
      part.type === 'summary_text' ? [{ text: part.text, type: 'summary' }] : []),
    ...(item.content ?? []).flatMap((part): ReasoningPartContent[] =>
      part.type === 'reasoning_text' ? [{ text: part.text, type: 'text' }] : []),
  ]

  return {
    content: reasoningContent,
    providerMetadata: { responses: {
      ...(item.encrypted_content == null ? {} : { encryptedContent: item.encrypted_content }),
      ...(item.id == null ? {} : { itemId: item.id }),
    } },
    type: 'reasoning',
  }
}

interface NormalizedOutputItem {
  messageId?: string
  parts: NormalizedPart[]
}

interface NormalizedPart {
  content: AssistantMessageContent
  init?: PartStartInit
  key?: PartKey
}

const normalizeFinishReason = (response: Partial<Responses.ResponseResource>): FinishReason | undefined => {
  if (response.status !== 'incomplete')
    return undefined

  const reason = response.incomplete_details?.reason
  switch (reason) {
    case 'content_filter':
      return 'content-filter'
    case 'max_output_tokens':
      return 'length'
    case null:
    case undefined:
      return undefined
    default:
      return reason
  }
}

const normalizeStatus = (status: Responses.ResponseResource['status'] | undefined): StepStatus => {
  switch (status) {
    case 'cancelled':
      return 'cancelled'
    case 'completed':
      return 'completed'
    case 'failed':
      return 'failed'
    case 'incomplete':
      return 'incomplete'
    case undefined:
    default:
      throw new Error(`unknown response status: ${status}`)
  }
}

export class ResponsesEventStream extends WireEventStream<ResponsesEvent> {
  constructor(source: string, includeRawEvents = false) {
    // Set from streamed deltas too, because a compatible endpoint can omit `output` on completion.
    let hasRefusal = false

    const normalizeOutputItem = (item: Responses.ItemField, index: number): NormalizedOutputItem => {
      if (item.type === 'function_call_output')
        return { parts: [] }
      if (item.type === 'function_call')
        return { parts: [{ content: normalizeToolCall(item), init: { callId: item.call_id, id: item.id, name: item.name } }] }
      if (item.type === 'message') {
        const parts = item.content.flatMap((part, contentIndex): NormalizedPart[] => {
          const content = normalizeContentPart(part)
          return content == null ? [] : [{ content, key: contentPartKey(index, contentIndex) }]
        })
        if (parts.some(part => part.content.type === 'refusal'))
          hasRefusal = true
        return { messageId: item.id, parts }
      }
      if (item.type === 'reasoning')
        return { parts: [{ content: normalizeReasoningPart(item) }] }
      return { parts: [{ content: { type: 'provider', value: item } }] }
    }

    const onItemAdded = (builder: EventBuilder, item: Responses.ItemField, index: number): void => {
      const normalized = normalizeOutputItem(item, index)
      for (const part of normalized.parts) {
        if (part.content.type !== 'provider')
          builder.start(part.key ?? index, part.content.type, part.init)
      }
      if (normalized.messageId != null)
        builder.meta({ messageId: normalized.messageId })
    }

    const onItemDone = (builder: EventBuilder, item: Responses.ItemField, index: number): NormalizedOutputItem => {
      // The done item is authoritative, including parts without deltas.
      const normalized = normalizeOutputItem(item, index)
      builder.meta({ messageId: normalized.messageId })
      for (const part of normalized.parts) {
        const key = part.key ?? index
        builder.start(key, part.content.type, part.init)
        builder.end(key, { content: part.content })
      }
      return normalized
    }

    const finishResponse = (builder: EventBuilder, response: Partial<Responses.ResponseResource>, defaultStatus?: StepStatus): void => {
      const status = normalizeStatus(response.status ?? defaultStatus)
      builder.meta({ model: response.model })
      if (response.usage != null)
        builder.meta({ usage: normalizeUsage(response.usage) })
      const output = response.output?.map((item, index) => onItemDone(builder, item, index))
      const message = output && {
        content: output.flatMap(item => item.parts.map(part => part.content)),
        id: output.findLast(item => item.messageId != null)?.messageId,
        role: 'assistant' as const,
      }
      if (status === 'failed') {
        const error = new XSAIError('model-error', response.error?.message ?? 'response failed', {
          cause: response.error ?? undefined,
        })
        builder.fail(error, message)
        return
      }

      if (status !== 'completed') {
        builder.done(status, normalizeFinishReason(response), message)
        return
      }

      builder.done(status, hasRefusal ? 'refusal' : 'stop', message)
    }

    super((event, builder) => {
      switch (event.type) {
        case 'error': {
          const error = 'error' in event ? event.error : event
          builder.fail(new XSAIError('model-error', error.message, {
            cause: error,
          }))
          break
        }
        case 'response.completed':
        case 'response.done':
        case 'response.failed':
        case 'response.incomplete':
          // The terminal response is authoritative and may arrive without item events.
          finishResponse(builder, event.response, event.type === 'response.done' ? 'completed' : undefined)
          break
        case 'response.content_part.added': {
          const content = normalizeContentPart(event.part)
          if (content != null)
            builder.start(contentPartKey(event.output_index, event.content_index), content.type)
          break
        }
        case 'response.content_part.done': {
          const content = normalizeContentPart(event.part)
          if (content != null) {
            const key = contentPartKey(event.output_index, event.content_index)
            builder.start(key, content.type)
            builder.end(key, { content })
          }
          break
        }
        case 'response.created':
          break
        case 'response.function_call_arguments.delta':
        case 'response.reasoning.delta':
        case 'response.reasoning_summary_text.delta':
          builder.delta(event.output_index, event.delta)
          break
        case 'response.function_call_arguments.done':
          break
        case 'response.in_progress':
        case 'response.output_text.done':
        case 'response.queued':
        case 'response.reasoning.done':
        case 'response.reasoning_summary_part.added':
        case 'response.reasoning_summary_part.done':
        case 'response.reasoning_summary_text.done':
          break
        case 'response.output_item.added':
          if (event.item != null)
            onItemAdded(builder, event.item, event.output_index)
          break
        case 'response.output_item.done':
          if (event.item != null)
            onItemDone(builder, event.item, event.output_index)
          break
        case 'response.output_text.delta':
        case 'response.refusal.delta': {
          const key = contentPartKey(event.output_index, event.content_index)
          const type = event.type === 'response.refusal.delta' ? 'refusal' : 'text'
          hasRefusal ||= type === 'refusal'
          builder.start(key, type)
          builder.delta(key, event.delta)
          break
        }
        case 'response.reasoning_text.delta':
          builder.start(event.output_index, 'reasoning')
          builder.delta(event.output_index, event.delta)
          break
        case 'response.reasoning_text.done':
        case 'response.refusal.done':
          break
      }
    }, source, includeRawEvents)
  }
}
