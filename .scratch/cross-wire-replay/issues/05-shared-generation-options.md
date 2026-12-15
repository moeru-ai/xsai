# Promote stopSequences and parallelToolCalls to LanguageModelOptions

Parent: ../map.md
Type: task
Labels: ready-for-agent
Status: resolved

## Scope

- Add `stopSequences?: string[]` and `parallelToolCalls?: boolean` to `LanguageModelOptions`. Remove them from the wire namespaces.
- Chat: `stop`, `parallel_tool_calls`.
- Messages: `stop_sequences`. `parallelToolCalls: false` maps to `disable_parallel_tool_use: true` on `tool_choice`.
- Responses: `parallel_tool_calls`. `stopSequences` is not supported.
- A wire that does not support a set option throws `invalid-input` before fetch. It does not ignore the option.

## Acceptance

- Each wire maps the options as listed.
- Responses rejects `stopSequences` before fetch.
- Affected tests, type checks and lint pass.

## Answer

Implemented in #364. Both options are in `LanguageModelOptions`. Adapters send `parallelToolCalls` only with tools and treat an empty `stopSequences` as unset. Responses rejects a non-empty `stopSequences` before fetch.
