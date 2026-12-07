# @xsai-ext/providers

Extra-small [models.dev](https://models.dev) catalog client and protocol router for xsAI.

- **Zero runtime dependencies** — never imports any xsAI wire adapter; only the adapters you inject are bundled.
- **Pure Web Standards** — uses `fetch` and `URL` with no `process.env` or Node-only APIs.
- **Declarative routing** — supports `${var}` templates in `baseURL`, `headers`, and `query`, plus declarative `auth` headers, with zero hardcoded vendor branches.
- **Open protocol set** — works with any xsAI adapter (`chat`, `responses`, `messages`, `speech`, `embeddings`, and future protocols such as `interactions`).

```sh
pnpm add xsai @xsai-ext/providers
```

## Quick start

```ts
import { createRouter, fetchCatalog } from '@xsai-ext/providers'
import { chat } from '@xsai/text-chat'
import { messages } from '@xsai/text-messages'
import { responses } from '@xsai/text-responses'
import { generateText } from 'xsai'

const catalog = await fetchCatalog({
  protocols: ['responses', 'messages', 'chat'],
  types: ['chat'],
})

if (!catalog.notModified) {
  const openrouter = createRouter(catalog.providers.openrouter, {
    adapters: { chat, messages, responses },
    apiKey: 'sk-or-...',
    protocols: ['responses', 'messages', 'chat'],
  })

  const { text } = await generateText(openrouter('openai/gpt-5'), {
    input: 'Say hello.',
  })
  console.log(text)
}
```

## API

### `fetchCatalog(options?)`

Downloads and normalizes the models.dev v2 catalog.

- `etag` — sends `If-None-Match` and returns `{ notModified: true }` on HTTP 304.
- `protocols` — keeps only routes for these protocols and drops models/providers with no remaining routes.
- `types` — filters by model type (e.g. `['chat']`).
- `description` — set to `false` to drop model descriptions for smaller caches.
- `fetch`, `signal`, `url` — replace the default `fetch`, abort signal, or catalog URL.

### `resolveRoute(provider, model, options)`

Pure route resolver with zero adapter imports. Resolves the first matching protocol in `options.protocols` (falling back to `provider.defaults` for unlisted models), interpolates `${var}` placeholders, applies declarative `auth`/`headers`/`query`, and returns `{ protocol, route, options: HttpOptions }`.

```ts
import { resolveRoute } from '@xsai-ext/providers'
import { responses } from '@xsai/text-responses'

const { options } = resolveRoute(provider, 'gpt-5', {
  apiKey: 'sk-...',
  protocols: ['responses', 'chat'],
})
const model = responses(options)
```

### `createRouter(provider, options)`

Wraps `resolveRoute` with caller-injected `adapters` so only the adapters you pass are bundled.

- `adapters` — map of protocol name to xsAI adapter function `(options: HttpOptions) => Model`.
- `protocols` — preference order (defaults to `Object.keys(adapters)`).
- `apiKey`, `headers` — static values or functions evaluated per call.
- `variables`, `baseURL`, `extraBody`, `fetch`, `transform` — passed through to `resolveRoute` and overridable per call.
- `router.resolve(model, overrides?)` — inspect the resolved route without invoking an adapter.
