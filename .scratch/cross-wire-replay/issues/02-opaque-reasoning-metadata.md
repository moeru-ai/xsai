# Move opaque reasoning data into providerMetadata

Parent: ../map.md
Type: task
Labels: ready-for-agent
Status: resolved
Blocked by: 01

## Scope

Implement the opaque-data decisions in `../map.md` for reasoning.

- Narrow `ReasoningPartContent.type` to `'summary' | 'text'`. Remove `ReasoningPart.id`.
- Responses event stream: put `encrypted_content` in `providerMetadata.responses.encryptedContent` and the item id in `providerMetadata.responses.itemId`.
- Messages event stream: keep `providerMetadata.messages.signature`. Map `redacted_thinking` to a `ReasoningPart` with `content: []` and `providerMetadata.messages.redactedData`.
- Responses replay: send a `reasoning` item only for a same-source part that has `encryptedContent` or `itemId`.
- Messages replay: send `thinking` and `redacted_thinking` only for a same-source part, as the endpoint returned it. An endpoint that returned unsigned thinking (Ollama, DeepSeek) gets it back unsigned.
- Chat replay: send reasoning `text` and `summary` from any source, like `TextPart`. Send `reasoning_details` and use `reasoning_field` only for a same-source message. Other messages use `reasoning_content`.
- Skip every other reasoning part on Messages and Responses. These wires have no unsigned reasoning field.

Reasoning `text` and `summary` are portable data. `source` only gates opaque data.
Chat sends portable reasoning because `reasoning_content` is a reasoning field that the server does not verify. opencode and Pydantic AI do the same. pi drops reasoning from another model, but the risk it names (the new model treats the reasoning as its visible reply) applies only when reasoning is converted to text.

Out of scope: some Chat models (DeepSeek, Kimi) require a reasoning field on every replayed assistant message. This depends on the model, not on the source. Add a `providerOptions.chat` option later if needed.

## Acceptance

- No adapter sends opaque reasoning data from another source or from a message without `source`.
- Messages never sends a `thinking` block from another source.
- Chat sends reasoning text from another source as `reasoning_content`, without `reasoning_details`.
- Same-source round trips still pass on all three wires.
- Affected tests, type checks and lint pass.

## Answer

Implemented. `ReasoningPartContent.type` is `'summary' | 'text'` and `ReasoningPart.id` is removed. Responses stores `encryptedContent` and `itemId`, and Messages stores `signature` and `redactedData`, in `providerMetadata`. Messages and Responses replay reasoning only to the same source, as the endpoint returned it, so unsigned thinking from Ollama or DeepSeek goes back unsigned. Chat sends reasoning text and summary from any source and its metadata only from the same source.
