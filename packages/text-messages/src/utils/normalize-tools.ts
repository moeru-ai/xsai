import type { Tool, ToolChoice } from '@xsai/text'

import type { MessagesTool, MessagesToolChoice } from '../types'
import type { MessagesProviderTool } from '../types/provider-options'

/** @internal */
export const normalizeTools = (tools?: readonly Tool[]): MessagesTool[] | undefined => tools?.map(tool => ({
  description: tool.description,
  input_schema: tool.inputSchema.schema as Record<string, unknown>,
  name: tool.name,
  strict: tool.strict,
}))

export const mergeTools = (
  providerTools?: readonly MessagesProviderTool[],
  tools?: readonly Tool[],
): (MessagesProviderTool | MessagesTool)[] | undefined => {
  const merged = [
    ...(providerTools ?? []),
    ...(normalizeTools(tools) ?? []),
  ]
  return merged.length === 0 ? undefined : merged
}

/** @internal */
export const normalizeToolChoice = (
  toolChoice: ToolChoice | undefined,
  parallelToolCalls: boolean | undefined,
  hasTools: boolean,
): MessagesToolChoice | undefined => {
  const choice: MessagesToolChoice | undefined = toolChoice == null
    ? undefined
    : typeof toolChoice === 'string'
      ? { type: toolChoice === 'required' ? 'any' : toolChoice }
      : { name: toolChoice.name, type: 'tool' }
  if (parallelToolCalls !== false || choice?.type === 'none' || (choice == null && !hasTools))
    return choice
  return { ...(choice ?? { type: 'auto' }), disable_parallel_tool_use: true }
}
