export interface GenerateContentProviderOptions {
  /** The name of a cached content, for example `cachedContents/abc`. */
  cachedContent?: string
  /**
   * Returns the calls and results of built-in tools as `toolCall` and `toolResponse` parts. A request that combines a
   * built-in tool with function declarations needs it, and only some models accept it.
   * https://ai.google.dev/gemini-api/docs/tool-combination
   */
  includeServerSideToolInvocations?: boolean
  safetySettings?: readonly GenerateContentSafetySetting[]
  /** Thinking controls. `reasoningEffort` sets `thinkingLevel` when this object does not. */
  thinkingConfig?: GenerateContentThinkingConfig
  /**
   * Built-in tools, for example `{ googleSearch: {} }`. They go before the function declarations.
   * https://ai.google.dev/gemini-api/docs/tools
   */
  tools?: readonly GenerateContentProviderTool[]
}

export interface GenerateContentProviderTool {
  [key: string]: unknown
}

export interface GenerateContentSafetySetting {
  category: string
  threshold: string
}

export interface GenerateContentThinkingConfig {
  includeThoughts?: boolean
  thinkingBudget?: number
  thinkingLevel?: string
}
