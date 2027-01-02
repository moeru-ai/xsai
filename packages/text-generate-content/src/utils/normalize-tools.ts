import type { Tool, ToolChoice } from '@xsai/text'

import type { GenerateContentToolChoice } from '../types'
import type { GenerateContentProviderTool } from '../types/provider-options'

/**
 * Built-in tools go first, then one tool that holds every function declaration.
 * https://ai.google.dev/api/caching#Tool
 */
export const mergeTools = (
  providerTools?: readonly GenerateContentProviderTool[],
  tools?: readonly Tool[],
): GenerateContentProviderTool[] | undefined => {
  const merged: GenerateContentProviderTool[] = [...(providerTools ?? [])]
  if (tools != null && tools.length > 0) {
    merged.push({
      functionDeclarations: tools.map(tool => ({
        description: tool.description,
        name: tool.name,
        parametersJsonSchema: tool.inputSchema.schema as Record<string, unknown>,
      })),
    })
  }
  return merged.length === 0 ? undefined : merged
}

/** @internal */
export const normalizeToolChoice = (toolChoice: ToolChoice | undefined): GenerateContentToolChoice | undefined => {
  switch (toolChoice) {
    case 'auto':
      return { mode: 'AUTO' }
    case 'none':
      return { mode: 'NONE' }
    case 'required':
      return { mode: 'ANY' }
    case undefined:
      return undefined
    default:
      return { allowedFunctionNames: [toolChoice.name], mode: 'ANY' }
  }
}
