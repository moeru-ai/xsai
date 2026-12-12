# Providers

`@xsai-ext/providers` resolves provider routes from the models.dev v2 catalog and creates xsAI models.
A provider is a service that hosts one or more AI models.
A protocol is the HTTP wire format that a model uses, such as `chat`, `responses`, or `messages`.
`@xsai-ext/providers-data` supplies prebuilt offline snapshots of that catalog.

<!-- @include: ./snippets/providers.md -->

## Create one provider

Call `createProvider(provider, options?)` to bind credentials and HTTP configuration once.
The returned object gives you one function for each xsAI task: `text`, `embed`, `speech`, `transcription`, `image`, `decision`, and `models`.
It also exposes `data` for static metadata and `resolve` for raw route inspection.

```ts
import type { Provider } from '@xsai-ext/providers'

declare const openaiData: Provider
// ---cut---
import { createProvider } from '@xsai-ext/providers'
import { embed, generateImage, generateSpeech, generateText, listModels } from 'xsai'

const { embed: embedModel, image, models, speech, text } = createProvider(openaiData, {
  apiKey: process.env.OPENAI_API_KEY,
})

const { text: reply } = await generateText(text('gpt-5'), { input: 'Hello.' })
await embed(embedModel('text-embedding-3-small'), { input: 'Hello.' })
await generateSpeech(speech('gpt-4o-mini-tts'), { input: reply, voice: 'alloy' })
await generateImage(image('gpt-image-1'), { input: 'A small robot.' })
await listModels(models())
```

Each task function selects the first protocol in the model route list that you registered.
If a model is not in the catalog, the function uses the default route of the provider.
To force a different protocol for one call, pass `protocol` in the call options.

```ts
import type { Provider } from '@xsai-ext/providers'

import { createProvider } from '@xsai-ext/providers'

declare const openaiData: Provider
const { text } = createProvider(openaiData)
// ---cut---
const fallback = text('gpt-5', {
  extraBody: { store: false },
  protocol: 'chat',
})
```

## Create multiple providers

Call `createProviders(data, options?)` when your application uses many providers from one map.
Pass each model as `provider/model`.
The router splits the string on the first slash, so model IDs with slashes work without escaping.

```ts
import type { ProvidersData } from '@xsai-ext/providers'

declare const allData: ProvidersData
// ---cut---
import { createProviders } from '@xsai-ext/providers'
import { generateText } from 'xsai'

const all = createProviders(allData, {
  apiKey: provider => provider.env.map(name => process.env[name]).find(Boolean),
})

await generateText(all.text('openai/gpt-5'), { input: 'Hello.' })
await generateText(all.text('opencode-go/claude-sonnet-4'), { input: 'Hello.' })
await generateText(all.text('openrouter/anthropic/claude-sonnet-4'), { input: 'Hello.' })

const openai = all.provider('openai')
await generateText(openai.text('gpt-5'), { input: 'Hello.' })
```

For `opencode` and `opencode-go`, `createProvider` generates one random string for the `OPENCODE_SESSION` variable.
Every call on that provider reuses that session ID unless you pass `OPENCODE_SESSION` in `variables` or set the `x-opencode-session` header.

## Use a local or custom endpoint

Pass an object with `baseURL` to `createProvider` or put it in a catalog for `createProviders`.
You can pass one URL string for all protocols or a map of protocol names to URLs.

```ts
import { createProvider } from '@xsai-ext/providers'
import { generateText } from 'xsai'

const ollama = createProvider({ baseURL: 'http://localhost:11434/v1/' }, {
  extraBody: { think: false },
})

await generateText(ollama.text('qwen3:32b'), { input: 'Hello.' })
```

## Avoid dynamic imports in bundles

The default `@xsai-ext/providers` entry loads installed `xsai` or `@xsai/*` packages on first use.
If you want zero dynamic imports for a browser bundle, import `createProvider` and `createProviders` from `@xsai-ext/providers/core`.
Pass the protocol factories that you use in `protocols`.

```ts
import type { Provider } from '@xsai-ext/providers/core'

declare const openaiData: Provider
// ---cut---
import { createProvider } from '@xsai-ext/providers/core'
import { generateText } from '@xsai/text'
import { chat } from '@xsai/text-chat'

const { text } = createProvider(openaiData, {
  apiKey: process.env.OPENAI_API_KEY,
  protocols: { text: { chat } },
})

await generateText(text('gpt-5'), { input: 'Hello.' })
```

## Register a custom protocol

You can register any custom protocol factory under its xsAI task in `protocols`.
The catalog normalizer maps known models.dev keys to xsAI names and converts other keys to camelCase.
For example, `generate-content` becomes `generateContent`, and `interactions` stays `interactions`.

```ts
import type { Provider } from '@xsai-ext/providers'
import type { HttpOptions } from '@xsai/shared'
import type { LanguageModel } from '@xsai/text'

declare const googleData: Provider
declare const interactions: (options: HttpOptions) => LanguageModel
// ---cut---
import { createProvider } from '@xsai-ext/providers'

const google = createProvider(googleData, {
  apiKey: process.env.GOOGLE_API_KEY,
  baseURL: { interactions: 'https://generativelanguage.googleapis.com/v1beta/' },
  protocols: { text: { interactions } },
})

const model = google.text('gemini-2.5-pro', { protocol: 'interactions' })
```

## Offline snapshots (`@xsai-ext/providers-data`)

`@xsai-ext/providers-data` ships prebuilt snapshots of the models.dev v2 provider data so your application needs no network request at startup.
Each package release runs `normalizeModelsDev` at build time, applies the built-in route patches, keeps xsAI-supported protocols and model types, and removes model `description` text to keep bundles small.

The package provides three entry patterns:

| Import path | Export | Use when |
| --- | --- | --- |
| `@xsai-ext/providers-data/<id>` | Default export (`Provider<ModelId>`) | You use one or a few providers and want the smallest bundle with typed model IDs. |
| `@xsai-ext/providers-data` | Named exports `providers` and `providerIds` | You need the full map or the list of available provider IDs. |
| `@xsai-ext/providers-data/full` | Default export (`Record<ProviderId, Provider>`) | You want to pass all providers directly to `createProviders`. |

```ts:no-twoslash
import anthropic from '@xsai-ext/providers-data/anthropic'
import allProviders from '@xsai-ext/providers-data/full'
import openai from '@xsai-ext/providers-data/openai'

import { providerIds, providers } from '@xsai-ext/providers-data'
```

You can combine offline snapshots with custom or local endpoints in `createProviders`:

```ts:no-twoslash
import anthropic from '@xsai-ext/providers-data/anthropic'
import openai from '@xsai-ext/providers-data/openai'

import { createProviders } from '@xsai-ext/providers'

const { text } = createProviders({
  anthropic,
  ollama: { baseURL: 'http://localhost:11434/v1/' },
  openai,
}, {
  apiKey: provider => provider.env.map(name => process.env[name]).find(Boolean),
})
```

If you need fresh provider data between package releases, model descriptions, or protocols outside the built-in xsAI set, use `fetchModelsDev` instead.

## Fetch live models.dev data

Call `fetchModelsDev(options?)` to download and normalize the models.dev v2 data at runtime.
The function uses standard Web `fetch` and `URL` with no file system code.
Pass `cache` with `get` and `set` methods to reuse ETag responses across runs.
If you set `staleOnError` to `true`, `fetchModelsDev` returns the cached providers when a network or HTTP error occurs.
If the abort signal stops the request, `fetchModelsDev` still throws the abort error.

```ts
import { createProviders, fetchModelsDev } from '@xsai-ext/providers'

const data = await fetchModelsDev({
  protocols: ['responses', 'messages', 'chat'],
  types: ['chat'],
})

const { text } = createProviders(data, {
  apiKey: provider => provider.env.map(name => process.env[name]).find(Boolean),
})
```

## Reference

`createProvider(input, options?)` accepts a `Provider` or `{ baseURL, id?, name? }`.
The `options` object accepts `apiKey`, `baseURL`, `extraBody`, `fetch`, `headers`, `protocols`, and `variables`.

`createProviders(data, options?)` accepts `Record<string, Provider | ProviderEndpoint>`.
In `options`, `apiKey`, `baseURL`, and `headers` can be values or functions that receive the resolved `Provider`.

`fetchModelsDev(options?)` accepts `cache`, `description`, `fetch`, `patches`, `protocols`, `signal`, `staleOnError`, `types`, and `url`.
`normalizeModelsDev(raw, options?)` normalizes a raw models.dev v2 object without making a network request.
`resolveRoute(provider, model, options)` resolves one route and returns `{ options, protocol, route }`.
