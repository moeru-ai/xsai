# Migrate from v0 to v1

xsAI v1 replaces flat option objects with model-first operations and three normalized text wire adapters.
Each operation takes a model as its first argument and an options object as its second argument.

## Replace packages

Replace v0 packages with their v1 equivalents before you update imports.

| v0 package | v1 package | Notes |
| --- | --- | --- |
| `@xsai/generate-text`, `@xsai/stream-text`, `@xsai/generate-object`, `@xsai/stream-object`, `@xsai/shared-chat`, `@xsai/tool` | `@xsai/text` plus a wire adapter | Pick `@xsai/text-chat`, `@xsai/text-responses`, or `@xsai/text-messages`. |
| `@xsai-ext/responses` | `@xsai/text-responses` | Use `responses()` with `generateText` or `streamText`. |
| `@xsai/utils-chat` | None | Construct plain `Message` objects directly. |
| `@xsai/generate-speech`, `@xsai/stream-speech`, `@xsai/generate-transcription`, `@xsai/stream-transcription` | `@xsai/audio` | One package covers speech and transcription. |
| `@xsai/shared-stream` | `@xsai/shared` | `EventSourceParserStream` moved to `@xsai/shared`. |
| `@xsai/embed`, `@xsai/image`, `@xsai/model`, `@xsai/shared`, `xsai`, `xsschema` | Same package name | Upgrade to the latest `1.0.0` release. |
| `@xsai-ext/providers` | `@xsai-ext/providers` and `@xsai-ext/providers-data` | Replaces `createOpenAI` and helper factories with catalog routing. |

If your project imports from the umbrella `xsai` package, keep using `xsai`.
It re-exports every core package except `xsschema`.

## Pass a model first

In v0, each call received `baseURL`, `apiKey`, and `model` in one flat object.
In v1, create a model with a wire adapter and pass that model first.

Before (v0):

```ts:no-twoslash
import { generateText } from '@xsai/generate-text'

const { text } = await generateText({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: 'https://api.openai.com/v1/',
  messages: [{ content: 'Hello.', role: 'user' }],
  model: 'gpt-4o',
})
```

After (v1):

```ts
import { generateText } from '@xsai/text'
import { chat } from '@xsai/text-chat'

const model = chat({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: 'https://api.openai.com/v1/',
  model: 'gpt-4o',
})

const { text } = await generateText(model, {
  input: 'Hello.',
})
```

Choose the adapter by HTTP wire protocol: `chat()` for Chat Completions, `responses()` for OpenAI Responses, and `messages()` for Anthropic Messages.
See [Choose an adapter](/text/adapters).

## Update text generation and streaming

Rename request options across `generateText` and `streamText`.

| v0 option | v1 option | Notes |
| --- | --- | --- |
| `messages` | `input` | Accepts `string` or `Message[]`. |
| `instructions` | Leading `system` message in `input` | There is no top-level `instructions` field, and `prepareStep` no longer receives one. For Responses only, `providerOptions.responses.instructions` sets the top-level Responses `instructions` field. A `system` message stays in `input`. |
| `maxTokens` | `maxOutputTokens` | Required by `@xsai/text-messages`. |
| `abortSignal` | `signal` | Standard `AbortSignal`. |
| `maxSteps` | `stopWhen: maxSteps(n)` | Defaults to `maxSteps(10)`. |
| `stop` | `stopSequences` | Shared by every adapter. Responses has no stop sequences and throws `invalid-input` when the array is not empty. |
| `parallelToolCalls` | `parallelToolCalls` | Shared by every adapter. Sent only when the request has tools. |
| `headers` | `headers` | Per call. Set after the adapter's own headers, so it can replace the authentication header. Use `headers` on `HttpOptions` for every call of a model. |
| `streamOptions`, `seed`, `frequencyPenalty`, `presencePenalty` | `providerOptions.<adapter>` | Adapter-specific fields live under `providerOptions`. |
| Extra body fields | `extraBody` on `HttpOptions` | Passed when you create the model. |

`streamText` now returns `ReadableStream<TextEvent>` directly instead of an object with `textStream`, `fullStream`, `steps`, and `messages`.
It starts the request only when a consumer reads the stream.
To collect the final result while you render deltas, read events and pass the stream to `collect()`.

```ts
import type { LanguageModel } from '@xsai/text'

declare const model: LanguageModel
// ---cut---
import { collect, streamText } from '@xsai/text'

const [renderStream, collectStream] = streamText(model, {
  input: 'Write one short sentence.',
}).tee()

const resultPromise = collect(collectStream)

for await (const event of renderStream) {
  if (event.type === 'text.delta')
    process.stdout.write(event.delta)
}

const result = await resultPromise
```

Update event listeners to the v1 `TextEvent` union.

| v0 event | v1 event | Notes |
| --- | --- | --- |
| `text.delta`, `reasoning.delta` | `text.delta`, `reasoning.delta` | Same `delta`, now indexed by `index`. |
| `text.start`, `reasoning.start`, `tool-call.start` | `content.start` | Inspect `contentType` (`'text'`, `'reasoning'`, `'refusal'`, `'tool-call'`, `'tool-result'`). |
| `text.done`, `reasoning.done`, `tool-call.done`, `tool-result.done` | `content.end` | Inspect `content.type` for the completed Part. |
| `step.done` | `step.end` | Carries `status`, `reason`, `message`, `usage`, and `error` when `status` is `'failed'`. |
| `error` | `step.end` with `status: 'failed'` | Stream errors can also reject the reader or `collect()`. |
| `onNativeEvent` (`@xsai-ext/responses`) | `raw` event | Set `includeRawEvents: true` to receive provider wire events. |

`prepareStep` now returns any field from `LanguageModelOptions` (except `signal`) plus an optional replacement `model`.
Remove workarounds that mutated request options between steps.
See [Text API](/text/api) and [Text events](/text/events).

## Update messages and Parts

v1 uses one `Message` shape for every text adapter.

- Replace `role: 'developer'` with `role: 'system'`. v1 has no `developer` role. OpenAI reads a `system` message as a developer message on its reasoning models.
- Replace `{ type: 'image_url', image_url: { url, detail } }` with `{ type: 'image', data, detail }`.
- Replace `{ type: 'input_audio', input_audio: { data, format } }` with `{ type: 'audio', data }` where `data` is a base64 `data:` URL.
- Replace Chat file objects with `{ type: 'file', data, filename?, detail? }`.
- Move tool results out of standalone `role: 'tool'` messages into `{ type: 'tool-result', callId, output, isError? }` Parts inside a `role: 'user'` message.
- Replace `tool_calls` on assistant messages with `{ type: 'tool-call', callId, name, arguments }` Parts. `callId` is the tool call id. Parts have no other provider id.
- Keep returned assistant messages unchanged when you replay them in later turns, and store them with `source` and every `providerMetadata`.
  Each message has the `source` of the request that produced it.
  An adapter sends endpoint-specific data back only when the message `source` equals its own request URL: reasoning signatures and encrypted content, Responses item ids, `phase` and `status`, and `provider` Parts.
  If you send a message to another wire or endpoint, the adapter sends only its portable content.
  Chat also sends reasoning text from any source.
  On Chat, `providerMetadata.chat.reasoning_details` on a reasoning Part can be one object or a list, depending on the endpoint. Replay it as you received it.
  Keep `refusal` Parts when you replay a message. An empty refusal sends nothing. With `messages()`, a non-empty refusal replays as a text block, because the Messages API has no refusal block.

See [Messages and Parts](/text/messages).

## Update tools and structured output

Rename `parameters` to `inputSchema` in `tool()`.
In v1, `strict` defaults to `false`.
If an endpoint requires strict tool schemas, set `strict: true` explicitly.

Before (v0):

```ts:no-twoslash
import { tool } from '@xsai/tool'
import * as z from 'zod'

const weather = await tool({
  description: 'Get the temperature.',
  execute: ({ city }, { abortSignal }) => `${city}: 21C`,
  name: 'get_weather',
  parameters: z.object({ city: z.string() }),
})
```

After (v1):

```ts
import { tool } from '@xsai/text'

import * as z from 'zod'

const weather = tool({
  description: 'Get the temperature.',
  execute: ({ city }, options) => {
    options?.signal?.throwIfAborted()
    return `${city}: 21C`
  },
  inputSchema: z.object({ city: z.string() }),
  name: 'get_weather',
})
```

`tool()` is synchronous when you pass a JSON Schema or a schema with native Standard JSON Schema support, such as Zod 4.2 or later.
If your schema library has none, pass `await withJsonSchema(schema)` from `xsschema` as `inputSchema`.
`withJsonSchema` keeps the original validator and types, so `tool()` still validates its input and infers its type.
If you need a plain JSON Schema instead, use `await toJsonSchema(schema, options)`.
`mode` selects the input or output side and defaults to `'input'`, and `target` selects the JSON Schema version and defaults to `'draft-07'`.
For Zod Mini and Zod before 4.2, the default side changed from output to input.
Pass `{ mode: 'output' }` if you need the output side.
`execute()` returns `string | ToolResultPartContent[]` unless you provide `outputSchema`.
In `ToolResultPartContent`, image Parts use `{ type: 'image', data }`, not `image_url`.
With `chat()`, keep images in tool results.
Chat Completions tool messages accept only text, so `chat()` keeps the text in the tool message and sends the images in one user message after the tool messages.
Do not remove the images or move them yourself.

For structured output, replace `generateObject` and `streamObject` with `outputFormat` on `generateText` or `streamText`.
See [Generate structured output](/text/structured-output).

Update `xsschema` calls to the v1 API:

- `validate(schema, value)` is removed. Call `schema['~standard'].validate(value)` directly.
- The `Infer` and `InferIn` types are removed. Use `Schema.InferOutput` and `Schema.InferInput` from `xsschema`.
- ArkType before 2.1.28 and Sury before 11.1 are no longer supported.
- Valibot conversion needs `@valibot/to-json-schema` 1.5 or later.
- Effect 3.19 or later and Effect 4 both work.

See [xsschema](/xsschema).


## Update audio, embeddings, images, and models

Every non-text capability uses the same model-first pattern.

| Operation | v0 return or option | v1 change |
| --- | --- | --- |
| `generateSpeech` | Returns `Promise<ArrayBuffer>` | Returns `Promise<Blob>`. Call `await blob.arrayBuffer()` if your pipeline needs an `ArrayBuffer`. |
| `generateTranscription` | Flat options with `file` | Pass `transcriptions()` or `transcriptionsNonStreaming()` first, and pass `{ audio: blob, fileName }`. |
| `streamTranscription` | Flat options | Pass `transcriptions()` first. Events are `transcription.start`, `transcription.text.delta`, `transcription.text.segment`, and `transcription.end`. |
| `embed`, `embedMany` | Flat options | Pass `embeddings({ baseURL, apiKey, model })` first. |
| `generateImage` | Flat options | Pass `images({ baseURL, apiKey, model })` first. |
| `listModels` | Flat options returning `Model[]` | Pass `models({ baseURL, apiKey })` first. Returns `ModelCatalogEntry[]` with `id` and `providerMetadata`. `created` and `owned_by` become `providerMetadata.models.created` and `providerMetadata.models.ownedBy`. Other fields, such as `context_length` from a gateway, stay in `providerMetadata.models` with their original names. |

Speech format, speed, and instructions move to `providerOptions.speech`.
Transcription prompt, temperature, response format, and granularities move to `providerOptions.transcriptions`.
See [Audio](/audio), [Embeddings](/embed), [Images](/image), and [Models](/model).

## Update providers and custom HTTP

`@xsai-ext/providers` v1 replaces `createOpenAI`, `createAnthropic`, `createChatProvider`, and `merge` with `createProvider` and `createProviders`.
Use `@xsai-ext/providers-data` for offline provider snapshots and route metadata.

If your code runs in a browser bundle, import from `@xsai-ext/providers/core` and pass `protocols` explicitly to avoid dynamic imports.

```ts
import type { Provider } from '@xsai-ext/providers/core'

declare const openai: Provider
// ---cut---
import { createProvider } from '@xsai-ext/providers/core'
import { generateText } from '@xsai/text'
import { chat } from '@xsai/text-chat'
import { responses } from '@xsai/text-responses'

const provider = createProvider(openai, {
  apiKey: process.env.OPENAI_API_KEY,
  protocols: { text: { chat, responses } },
})

const { text } = await generateText(provider.text('gpt-5'), {
  input: 'Hello.',
})
```

For local or custom endpoints, pass `{ baseURL }` to `createProvider`, or construct wire adapters directly with `chat()`, `responses()`, `speech()`, and `models()`.
See [Providers](/providers).

The custom `fetch` option in `HttpOptions` changed signature:

- v0: `(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>`
- v1: `(request: Request) => Promise<Response>`

Update any custom `fetch` wrapper that reads `init.headers` or `init.body`.
Use `new Request(request, ...)` or `await request.clone().text()` instead.
If you used a custom `fetch` to wrap a non-OpenAI TTS or chat service, implement a custom `SpeechModel` or `LanguageModel` function directly.
See [Write a custom model](/advanced/custom-models).

## Update error handling

Replace `APICallError` checks with `HttpError` and `XSAIError` from `@xsai/shared`.

| v0 | v1 |
| --- | --- |
| `error instanceof APICallError` | `HttpError.isInstance(error)` |
| `error.statusCode` | `error.status` |
| `error.responseHeaders['retry-after']` | `error.headers.get('retry-after')` |
| `error instanceof TypeError` for network failures | `XSAIError.isInstance(error) && error.code === 'network-error'` |

See [Shared](/shared).

## Protect persisted history and ecosystem packages

Before you ship a v1 upgrade to existing users, make sure that two boundaries stay safe:

1. Persisted v0 messages or provider continuations: do not pass stored v0 wire payloads directly into v1 `input`. Version your stored records and re-project older turns from portable conversation data.
2. Third-party or local ecosystem packages built for v0: isolate them behind a small v1 model adapter (`LanguageModel`, `SpeechModel`, or `TranscriptionModel`) until those packages upgrade to v1.
