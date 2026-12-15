# Choose an adapter

A wire adapter translates one HTTP protocol into xsAI's shared text events.
Choose it by the protocol that your endpoint speaks, not by the provider name.
Many providers and gateways accept the same protocol, so one adapter often covers several of them.

| Protocol | Package | Factory | Request path |
| --- | --- | --- | --- |
| OpenAI Responses | `@xsai/text-responses` | `responses()` | `responses` |
| Chat Completions | `@xsai/text-chat` | `chat()` | `chat/completions` |
| Anthropic Messages | `@xsai/text-messages` | `messages()` | `messages` |

Each factory returns a `LanguageModel`.
Pass it to `generateText` or `streamText`.
Adapters always request a streamed response, and `generateText` collects it for you.

::: code-group

```ts [Responses]
import { responses } from '@xsai/text-responses'

const model = responses({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: 'https://api.openai.com/v1/',
  model: 'gpt-6-luna',
})
```

```ts [Chat Completions]
import { chat } from '@xsai/text-chat'

const model = chat({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: 'https://api.openai.com/v1/',
  model: 'gpt-6-luna',
})
```

```ts [Anthropic Messages]
import { messages } from '@xsai/text-messages'

const model = messages({
  apiKey: process.env.ANTHROPIC_API_KEY,
  baseURL: 'https://api.anthropic.com/v1/',
  model: 'claude-haiku-5.5',
})
```

:::

## HTTP options

All three factories take the same options.

| Option | Description |
| --- | --- |
| `baseURL` | Required. The API root as a string or `URL`, including its version prefix such as `/v1/`. The adapter appends its request path. |
| `model` | Required. The model ID that the service expects. |
| `apiKey` | Sent as a bearer token. Messages sends it as `x-api-key`. |
| `headers` | Extra request headers. The `headers` option of a call replaces them by name. |
| `fetch` | Replaces `fetch`. It receives a complete `Request` and returns a `Response`. |

Keep API keys out of client bundles.
For errors that the adapters throw, see [shared](/shared).

## Provider options

Fields that have no shared meaning go into `providerOptions`, under the namespace of the adapter.

| Namespace | Fields |
| --- | --- |
| `responses` | `frequencyPenalty`, `presencePenalty`, `include`, `instructions`, `store`, and provider tools. |
| `chat` | `frequencyPenalty`, `presencePenalty`, `seed`, `topK`. |
| `messages` | `betas`, `cacheControl`, `mcpServers`, `thinking`, and provider tools. |

```ts
import type { LanguageModel } from '@xsai/text'

declare const model: LanguageModel
// ---cut---
import { generateText } from '@xsai/text'

await generateText(model, {
  input: 'Say hello.',
  providerOptions: { responses: { store: true } },
})
```

Shared fields such as `maxOutputTokens`, `reasoningEffort`, `serviceTier`, `parallelToolCalls`, and `stopSequences` stay outside `providerOptions`.
Support by an adapter does not mean that every compatible endpoint accepts every field.

## Adapter differences

Responses sets `store` to `false` unless you change it.
`providerOptions.responses.instructions` goes into the top-level Responses `instructions` field. A `system` message stays in `input`.
Responses has no stop sequences, so it throws `invalid-input` before the request when `stopSequences` is not empty.

Chat Completions tool messages accept only text.
For a tool result with images, Chat keeps the text in the tool message and sends the images in one user message after the tool messages of that turn.

Messages requires `maxOutputTokens` and throws `invalid-input` without it.
Messages sends `parallelToolCalls: false` as `disable_parallel_tool_use: true` on `tool_choice`. Without `toolChoice`, it uses `auto`. It sends nothing for `toolChoice: 'none'` or when the request has no tools.
It sends `anthropic-version: 2023-06-01`.
`betas` is an array of strings, joined into the `anthropic-beta` header.
Each entry in `mcpServers` needs `name`, `type: 'url'`, and `url`, with an optional `authorization_token`.

`providerOptions.messages.thinking` selects the thinking mode.
Use `{ type: 'adaptive' }`, `{ type: 'enabled', budget_tokens: 2048 }`, `{ type: 'disabled' }`, or `{ type: 'between_tools' }`.
For adaptive or enabled thinking, `display` accepts `'summarized'` or `'omitted'`.
Keep reasoning depth in `reasoningEffort`, which maps to `output_config.effort`.
Thinking modes and their compatibility with effort depend on the model.
The adapter sends both fields independently and leaves their validation to the endpoint.
See [Anthropic thinking configuration](https://platform.claude.com/docs/en/build-with-claude/thinking).

`providerOptions.messages.cacheControl` maps to the request-level `cache_control` field.
Use `{ type: 'ephemeral' }` for automatic caching with the endpoint's default lifetime.
Set `ttl` to `'5m'` or `'1h'` to select the cache lifetime.
The endpoint caches the prompt prefix through the last cacheable part.
Cache control leaves thinking, effort, and output format unchanged.
See [Anthropic automatic caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching#automatic-caching).

To place a breakpoint yourself, set `providerMetadata.messages.cacheControl` on a `text` Part, such as one in a leading `system` message. This combines with the request-level field, which is useful when a prompt ends in content that changes on every request.

A `system` message at the start of `input` goes into the top-level `system` field. A later one stays in place as a mid-conversation system message, which keeps the cached prefix. Not every model accepts these, and Anthropic's rules for where they can go apply. To clear one after a turn, set `providerMetadata.messages.clearAt` to `'next_user_message'` and add its beta to `betas`.

Provider tools for Messages and Responses are plain objects with a string `type` and fields specific to the protocol.
They are separate from the executable tools that you create with `tool()`.
For their exact shapes, read the exported types of [`@xsai/text-responses`](https://github.com/moeru-ai/xsai/blob/main/packages/text-responses/src/index.ts) and [`@xsai/text-messages`](https://github.com/moeru-ai/xsai/blob/main/packages/text-messages/src/index.ts).

Some services return content that has no shared form.
Keep the assistant messages that `generateText` returns, and send them back unchanged in later turns.
