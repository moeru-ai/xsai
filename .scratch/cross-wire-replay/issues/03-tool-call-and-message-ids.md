# Move Responses item ids out of the portable contract

Parent: ../map.md
Type: research
Labels: needs-info
Status: open
Blocked by: 01

## Question

Does the OpenAI Responses API accept these inputs under `store: false`?

1. A `reasoning` item with `encrypted_content` and no `id`.
2. A `function_call` item with no `id`.
3. An assistant `message` item with no `id`, after a reasoning item.

## Evidence so far

Vercel AI SDK (`packages/openai/src/responses/convert-to-openai-responses-input.ts`) never sends a `function_call` id when `store` is false.
It sends a reasoning item without `id` when it has `encrypted_content`. A source comment says the API accepts this.
It uses item ids only to build `item_reference` items when `store` is true.
Not yet verified against the live API.

## Proposed change if all three are accepted

- Remove `ToolCallPart.id`. Store the Responses item id in `providerMetadata.responses.itemId` on the tool call part.
- Move `AssistantMessage.id` to `providerMetadata.responses.itemId` / `providerMetadata.messages.id`, and update the `CONTEXT.md` convention for `step.end.message.id`.
- Responses replays no item ids.

If one is rejected, keep that id in `providerMetadata.responses` and replay it only for a same-source message.
