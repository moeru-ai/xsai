export interface GenerateContentGroundingChunk {
  [key: string]: unknown
  web?: { [key: string]: unknown, title?: string, uri?: string }
}

/**
 * Search results and citations of a grounded answer.
 * https://ai.google.dev/gemini-api/docs/google-search
 */
export interface GenerateContentGroundingMetadata {
  [key: string]: unknown
  groundingChunks?: GenerateContentGroundingChunk[]
  groundingSupports?: GenerateContentGroundingSupport[]
  searchEntryPoint?: { [key: string]: unknown, renderedContent?: string }
  webSearchQueries?: string[]
}

export interface GenerateContentGroundingSupport {
  [key: string]: unknown
  groundingChunkIndices?: number[]
  /** `startIndex` and `endIndex` count UTF-8 bytes of the response text. */
  segment?: { endIndex?: number, partIndex?: number, startIndex?: number, text?: string }
}

export interface GenerateContentPartMetadata {
  /**
   * The grounding of the response. It is set on the last text part of the step, because the wire sends it once per
   * candidate.
   */
  groundingMetadata?: GenerateContentGroundingMetadata
  /** The opaque reasoning context of this part. The next request to the same endpoint sends it back on this part. */
  thoughtSignature?: string
}
