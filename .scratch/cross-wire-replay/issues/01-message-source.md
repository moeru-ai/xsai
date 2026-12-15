# Add message-level source and remove ProviderPart.source

Parent: ../map.md
Type: task
Labels: ready-for-agent
Status: open

## Scope

Implement the source decisions in `../map.md`.

- Add `source?: string` to `AssistantMessage`.
- Chat, Messages and Responses set `source` on the `step.end` message to the request URL they already compute.
- Remove `ProviderPart.source`. Adapters compare `message.source` with their own source before they replay a `ProviderPart`.
- `streamText` and collected results keep `source` on every assistant message.
- Add `source` to `CONTEXT.md`.

## Acceptance

- Each adapter's `step.end` message has the request URL as `source`.
- A `ProviderPart` is replayed only when the message `source` equals the request URL.
- A message without `source` replays no `ProviderPart`.
- Affected tests, type checks and lint pass.
