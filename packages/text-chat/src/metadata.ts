import type { ChatReasoningDetail } from './types'

export interface ChatPartMetadata {
  /** Structured reasoning as a list (OpenRouter) or one object (AiHubMix), replayed unchanged. */
  reasoning_details?: ChatReasoningDetail | ChatReasoningDetail[]
  /** Which assistant-message field carried reasoning on this wire. */
  reasoning_field?: 'reasoning' | 'reasoning_content'
}
