import type { HttpOptions } from '@xsai/shared'
import type { LanguageModel } from '@xsai/text'

import type { GenerateContentPartMetadata } from './types/provider-metadata'
import type { GenerateContentProviderOptions } from './types/provider-options'

import { requestURL } from '@xsai/shared'
import { resolveSchema, wireRequest } from '@xsai/text/internal'

import { GenerateContentEventStream, mergeTools, normalizeInput, normalizeToolChoice } from './utils'

export type * from './types/provider-metadata'
export type * from './types/provider-options'

declare module '@xsai/text' {
  interface LanguageModelProviderOptions {
    generateContent?: GenerateContentProviderOptions
  }

  interface PartProviderMetadata {
    generateContent?: GenerateContentPartMetadata
  }
}

/** A model id is a resource name such as `models/gemini-helium`. A bare id gets the `models/` collection. */
const modelResource = (model: string): string => model.includes('/') ? model : `models/${model}`

/**
 * The Gemini API `streamGenerateContent` endpoint.
 * https://ai.google.dev/api/generate-content
 */
export const generateContent = (options: HttpOptions): LanguageModel => async (modelOptions) => {
  const source = requestURL(options.path ?? `${modelResource(options.model)}:streamGenerateContent?alt=sse`, options.baseURL).toString()
  const { contents, systemInstruction } = normalizeInput(modelOptions.input, source)
  const providerOptions = modelOptions.providerOptions?.generateContent
  const tools = mergeTools(providerOptions?.tools, modelOptions.tools)
  const functionCallingConfig = normalizeToolChoice(modelOptions.toolChoice)
  const outputFormat = modelOptions.outputFormat == null ? undefined : resolveSchema(modelOptions.outputFormat).schema
  const thinkingConfig = providerOptions?.thinkingConfig
    ?? (modelOptions.reasoningEffort == null ? undefined : { thinkingLevel: modelOptions.reasoningEffort })
  const generationConfig = {
    maxOutputTokens: modelOptions.maxOutputTokens,
    responseJsonSchema: outputFormat,
    responseMimeType: outputFormat == null ? undefined : 'application/json',
    stopSequences: modelOptions.stopSequences?.length === 0 ? undefined : modelOptions.stopSequences,
    temperature: modelOptions.temperature,
    thinkingConfig,
    topP: modelOptions.topP,
  }
  const toolConfig = functionCallingConfig == null && providerOptions?.includeServerSideToolInvocations == null
    ? undefined
    : { functionCallingConfig, includeServerSideToolInvocations: providerOptions?.includeServerSideToolInvocations }

  return wireRequest({
    body: {
      cachedContent: providerOptions?.cachedContent,
      contents,
      generationConfig: Object.values(generationConfig).every(value => value === undefined) ? undefined : generationConfig,
      safetySettings: providerOptions?.safetySettings,
      systemInstruction,
      toolConfig,
      tools,
    },
    headers: {
      ...options.headers,
      'Content-Type': 'application/json',
      'x-goog-api-key': options.apiKey ?? options.headers?.['x-goog-api-key'],
    },
    path: source,
  }, options, modelOptions, new GenerateContentEventStream(source, modelOptions.includeRawEvents))
}
