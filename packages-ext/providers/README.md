# @xsai-ext/providers

Extra-small protocol-driven provider registry and [models.dev](https://models.dev) catalog client for xsAI.

- **Zero runtime dependencies** — automatically discovers installed `xsai` or `@xsai/*` packages when `protocols` is omitted, or accepts explicit protocol factories for strict tree-shaking.
- **Open & custom protocols** — works with every xsAI protocol (`chat`, `responses`, `messages`, `embeddings`, `speech`, `transcriptions`, `generations`, `decisions`, `systemone`) and custom protocol factories (e.g. `interactions`, `generateContent`). Unknown upstream protocol names are normalized to camelCase.
- **Model-native protocol routing** — picks the model's native protocol first among registered protocols, with per-call `protocol` overrides.
- **Pure Web Standards & optional caching** — uses `fetch` and `URL` with an optional `{ get, set }` cache hook, no `process.env` or Node-only APIs.

```sh
pnpm add xsai @xsai-ext/providers
```

## Quick start

### Zero-config registry (`createProviders`)

When `protocols` is omitted, `load()` / `refresh()` automatically discovers installed `xsai` or `@xsai/*` packages (silently skipping uninstalled ones):

```ts
import { createProviders } from '@xsai-ext/providers'
import { generateText } from 'xsai'

const providers = createProviders()
await providers.refresh()

const llm = providers.model('openrouter', 'anthropic/claude-sonnet-4', {
  apiKey: 'sk-or-...',
})
const { text } = await generateText(llm, { input: 'Say hello.' })
console.log(text)
```

### Explicit / custom protocols & local providers

Pass `protocols` explicitly for strict tree-shaking or custom protocol factories:

```ts
import { createProviders, defineProvider } from '@xsai-ext/providers'
import { chat } from '@xsai/text-chat'
import { messages } from '@xsai/text-messages'
import { responses } from '@xsai/text-responses'

const providers = createProviders({
  protocols: {
    chat,
    messages,
    responses,
    // Custom protocol factory (e.g. Google Interactions):
    // interactions: myInteractionsAdapter,
  },
  providers: [
    defineProvider({ baseURL: 'http://localhost:11434/v1', id: 'ollama', name: 'Ollama' }),
  ],
  slim: true,
})
```

### Single provider (`createProvider`)

```ts
import openaiData from '@xsai-ext/providers-data/openai'

import { createProvider } from '@xsai-ext/providers'
import { speech } from '@xsai/audio'
import { chat } from '@xsai/text-chat'
import { responses } from '@xsai/text-responses'
import { generateSpeech, generateText } from 'xsai'

const openai = createProvider(openaiData, {
  apiKey: 'sk-...',
  protocols: { chat, responses, speech },
})

const { text } = await generateText(openai('gpt-5', { protocol: 'responses' }), {
  input: 'Say hello.',
})
const audio = await generateSpeech(openai('tts-1', { protocol: 'speech' }), {
  input: text,
  voice: 'alloy',
})
```

## API

### `createProviders(options?)`

Creates a protocol-aware provider registry with optional cache support.

- `protocols` — optional map of protocol name to `(options: HttpOptions) => TModel` factory. When omitted, `load()` / `refresh()` automatically discovers installed `xsai` / `@xsai/*` packages.
- `providers` — initial static or custom providers (preserved across `refresh()`).
- `cache` — optional `{ get, set }` cache hook (sync or async). Sync `get()` hydrates immediately on creation; async caches can be hydrated offline with `await providers.load()`.
- `slim` — strips `description`, `capabilities`, `cost`, and `compatibility` during `refresh()` for compact caches.
- `providers.refresh({ fetch?, force?, signal? })` — revalidates against models.dev v2 using ETag, returns `true` if updated or `false` on HTTP 304, and throws on errors without clearing existing in-memory data.
- `providers.list()` / `providers.get(id)` / `providers.models(id?)` — synchronous reads of supported providers and models.
- `providers.model(providerId, modelId, options?)` / `providers.resolve(providerId, modelId, options?)` — constructs a typed model or inspects the resolved `HttpOptions`.

### `createProvider(provider, options)`

Binds a single `Provider` to caller-supplied `protocols` and default credentials/headers.

- `client(model, options?)` — returns a typed model; pass `{ protocol }` to select a specific protocol.
- `client.resolve(model, options?)` — resolves `HttpOptions` without invoking the adapter.
- `client.models()` / `client.provider` — filtered models and provider metadata.

### `defineProvider(options)`

Creates a custom or local `Provider` (e.g. Ollama, vLLM, Whisper.cpp, or a custom gateway) from either a single `{ baseURL, protocol? }` or multi-protocol `{ routes }`, automatically extracting `${var}` template variables.

### `discoverProtocols(importer?)`

Attempts to import `xsai` first, then silently falls back to individual `@xsai/*` subpackages (`@xsai/text-chat`, `@xsai/text-messages`, `@xsai/text-responses`, `@xsai/embed`, `@xsai/audio`, `@xsai/image`, `@xsai/decide`).

### Low-level helpers

- `resolveRoute(provider, model, options)` — pure route resolver (model-native protocol order first, falling back to `provider.defaults`).
- `fetchCatalog(options?)` — fetches and normalizes models.dev v2 directly into `Record<string, Provider>`, with optional `cache`, `protocols`, and `slim`.
- `normalizeCatalog(raw, options?)` / `computeDefaults(models)` / `normalizeProtocol(key)` — pure normalization primitives.
