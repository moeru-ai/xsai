# Move Responses item ids out of the portable contract

Parent: ../map.md
Type: task
Labels: ready-for-agent
Status: resolved
Blocked by: 01

## Question

Does the OpenAI Responses API accept these inputs under `store: false`?

1. A `reasoning` item with `encrypted_content` and no `id`.
2. A `function_call` item with no `id`.
3. An assistant `message` item with no `id`, after a reasoning item.

## Evidence so far

OpenAI OpenAPI spec (`openai/openai-openapi`, `openapi.json`):

- `FunctionToolCall` requires `type`, `call_id`, `name`, `arguments`. `id` is optional.
- `ReasoningItem` requires `id`, `summary`, `type`.
- An assistant `message` with `output_text` content matches `OutputMessage`, which requires `id`, `type`, `role`, `content`, `status`. `EasyInputMessage` needs no `id`, but its content is input content.
- `OutputMessage.phase` (`commentary` / `final_answer`): "preserve and resend phase on all assistant messages — dropping it can degrade performance."

OpenAI guides (`developers.openai.com/api/docs/guides/reasoning.md`, `conversation-state.md`, `keep-prefix-unchanged.md`):

- With `store: false`, preserve every item in the response `output` and replay it unchanged, including encrypted reasoning and assistant `phase`.
- The official SDK helper `toResponseInputItems` (`openai-node`, `src/lib/responses/ResponseInputItems.ts`) keeps output items as they are, ids included, and removes only SDK-only fields.
- On newer models, the API drops reasoning items that follow a change to earlier history (`prefix_mismatch` in `input_transformations`). It reports removed reasoning items by `id`.

Vercel AI SDK sends reasoning without `id` when it has `encrypted_content`, and never sends a `function_call` id with `store: false`. A source comment says the API accepts this. This is practice, not a documented contract.

Not verified against the live API.

## Conclusion

The documents do not say that ids can be omitted. The spec requires them on reasoning items and assistant output messages, and the guides tell callers to replay output items unchanged.
Keep ids and replay them only for a same-source message.
Every Responses output item needs its own id, and assistant messages also need `phase` and `status`.
xsAI keeps one `AssistantMessage.id` per step, so a step with several message items loses ids, and it drops `phase`.

## Proposed change

- Remove `ToolCallPart.id`. Store the `function_call` item id in `providerMetadata.responses.itemId` on the tool-call part.
- Store each message item's `itemId`, `phase` and `status` in `providerMetadata.responses` on its text and refusal parts. Responses rebuilds one message item per `itemId` on replay.
- Remove `AssistantMessage.id`. No other wire replays it. Update the `CONTEXT.md` convention for `step.end.message.id`.
- Responses replays these fields only for a same-source message, like reasoning metadata.

## Answer

Implemented. `ToolCallPart.id` and `AssistantMessage.id` are removed. Responses keeps `itemId` and `status` on tool-call Parts, and `itemId`, `phase` and `status` on text and refusal Parts, in `providerMetadata.responses`. Replay rebuilds one message item per `itemId` and sends these fields only to the same source. A text or refusal Part now ends with its message item, because only the item carries `phase` and `status`.
