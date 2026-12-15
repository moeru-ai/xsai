# Move opaque reasoning data into providerMetadata

Parent: ../map.md
Type: task
Labels: ready-for-agent
Status: open
Blocked by: 01

## Scope

Implement the opaque-data decisions in `../map.md` for reasoning.

- Narrow `ReasoningPartContent.type` to `'summary' | 'text'`. Remove `ReasoningPart.id`.
- Responses event stream: put `encrypted_content` in `providerMetadata.responses.encryptedContent` and the item id in `providerMetadata.responses.itemId`.
- Messages event stream: keep `providerMetadata.messages.signature`. Map `redacted_thinking` to a `ReasoningPart` with `content: []` and `providerMetadata.messages.redactedData`.
- Responses replay: send a `reasoning` item only for a same-source part that has `encryptedContent` or `itemId`.
- Messages replay: send `thinking` only for a same-source part with a `signature`, and `redacted_thinking` only for a same-source part with `redactedData`.
- Chat replay: send `reasoning_details` only for a same-source message.
- Skip every other reasoning part on Messages and Responses.

## Open question

Does Chat send plain reasoning text (`reasoning_content` / `reasoning`) from another source?
Pydantic AI sends unsigned plain-text reasoning from any provider because the field is not verified.
The strict default is to send it only for a same-source message. Decide before implementation.

## Acceptance

- No adapter sends opaque reasoning data from another source or from a message without `source`.
- Messages never sends a `thinking` block without a signature.
- Same-source round trips still pass on all three wires.
- Affected tests, type checks and lint pass.
