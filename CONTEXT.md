# xsAI

Glossary for `@xsai/text` and the text wire adapter packages: normalized streaming over the three dominant LLM wire protocols.

## Language

**Wire adapter**:
A package that adapts one provider *wire protocol* — `text-chat` (Chat Completions), `text-messages` (Anthropic Messages), `text-responses` (OpenAI Responses), `text-generate-content` (Gemini API `generateContent`). One wire can serve many providers and gateways; the adapter owns only wire-shaped concerns.
_Avoid_: provider, API client

**Language model**:
The `LanguageModel` function every wire adapter satisfies: `(options) => Promise<ReadableStream<TextEvent>>`. Its required `LanguageModelOptions` object carries input, tools, and wire options. The universal seam callers program against.
_Avoid_: model instance, provider object

**Part**:
One entry of a message's `content` array. Assistant parts include text, reasoning, refusal, and tool calls; a user message can contain local tool results. Content events address a part by its `index` in that message.
_Avoid_: block, chunk, content item

**TextEvent**:
The stream vocabulary: `step.start`, `content.start`, `text.delta`, `reasoning.delta`, `refusal.delta`, `tool-call.delta`, `content.end`, `step.end`, plus opt-in `raw` events. Wire adapters translate wire frames into normalized events; a loop also emits content events for local tool results.
_Avoid_: chunk, SSE event

**Source**:
The request URL of the step that produced an assistant message, set by the wire adapter on the `step.end` message. An adapter replays endpoint-specific data in a message only when the message source equals its own request URL. A message without a source is portable.
_Avoid_: provider, origin

**Raw event**:
A decoded wire event exposed alongside normalized `TextEvent`s for observation.
_Avoid_: unknown event

**Event builder**:
The internal `eventBuilder` in `text` that owns part bookkeeping — index assignment, delta accumulation, tool-call identity fallback — and the termination invariant. Adapters feed it part-level facts; wire semantics (finish-reason mapping, usage shape) stay in the adapter.

**Terminal event**:
A wire that delivers a terminal signal ends with exactly one `step.end` event. Non-failed terminal events carry a normalized `status` (`completed`, `incomplete`, or `cancelled`) and optional string `reason`; provider-declared failures carry `status: 'failed'` and an `error`. A wire stream that ends without a terminal signal is truncated — the stream rejects instead of ending.
_Avoid_: end-of-stream sentinel

**Collect**:
The consumer-side operation that turns a completed text-generation event stream into a result. It can collect a multi-step loop, including tool results; in-progress rendering consumes the stream directly.
_Avoid_: complete, runSync

## Conventions

- Mechanics are shared, semantics are wire-native: index bookkeeping and termination live in the event builder; adapters normalize finish reasons, statuses, usage fields, and provider errors.
- `tool-call.delta` identifies its part by `index`; its `callId` is always the tool **call id**, never a provider item id. The normalized `callId` is stable after it is first exposed, even if a provider call id arrives later.
- Messages and Parts carry no provider ids in shared fields. A wire that needs its item ids, such as Responses, keeps them in `providerMetadata` of the Part and replays them only to the message source.
- `reason` is an optional normalized string; known reasons use the shared vocabulary and unknown provider reasons remain raw strings. `status` carries the normalized response state.
- A refusal is its own part (`refusal` + `refusal.delta`), never folded into `text`; a wire whose refusal is only a stop condition (Anthropic `stop_reason`) maps it to `reason: 'refusal'` instead.
- `outputFormat` is the structured-output request schema (raw JSON Schema or `StandardJSONSchemaV1`), always sent strict; `resolveSchema` (shared with `tool()`) only resolves it to JSON Schema, while each adapter's `normalizeSchema` applies its wire-specific supported subset before mapping it to the wire format field (`response_format` / `text.format` / `output_config.format`).
