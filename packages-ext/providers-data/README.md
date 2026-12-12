# @xsai-ext/providers-data

Prebuilt offline [models.dev](https://models.dev) provider snapshots for [`@xsai-ext/providers`](../providers).

- **Pure data, zero runtime dependencies** — ships compact per-provider ESM modules and minimal `.d.ts` files (with `full.js` re-exporting them without duplicating data).
- **Generated at build/publish time** — no generated provider tables are committed to Git.
- **Tree-shakeable per-provider subpaths** — import a single provider or the full offline catalog.

```sh
pnpm add @xsai-ext/providers @xsai-ext/providers-data
```

## Usage

### Single provider

```ts
import openaiData from '@xsai-ext/providers-data/openai'

import { createProvider } from '@xsai-ext/providers'
import { responses } from '@xsai/text-responses'
import { generateText } from 'xsai'

const openai = createProvider(openaiData, {
  apiKey: 'sk-...',
  protocols: { responses },
})

const { text } = await generateText(openai('gpt-5'), {
  input: 'Say hello.',
})
```

### Offline fallback with `createProviders()`

```ts
import { createProviders } from '@xsai-ext/providers'
import { providers as snapshot } from '@xsai-ext/providers-data'
import { chat } from '@xsai/text-chat'
import { responses } from '@xsai/text-responses'

const providers = createProviders({
  protocols: { chat, responses },
  providers: snapshot,
})

// Optionally refresh in the background; existing snapshot stays intact on failure.
await providers.refresh().catch(() => {})
```

## Build

```sh
# Fetch the latest models.dev v2 catalog and generate dist/
pnpm --filter @xsai-ext/providers-data build

# Or build from a local catalog JSON file
pnpm --filter @xsai-ext/providers-data build ./api.json
```
