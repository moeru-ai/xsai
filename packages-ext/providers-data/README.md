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
import openai from '@xsai-ext/providers-data/openai'

import { createRouter } from '@xsai-ext/providers'
import { responses } from '@xsai/text-responses'
import { generateText } from 'xsai'

const router = createRouter(openai, {
  adapters: { responses },
  apiKey: 'sk-...',
})

const { text } = await generateText(router('gpt-5'), {
  input: 'Say hello.',
})
```

### Offline fallback with `fetchCatalog()`

```ts
import { fetchCatalog } from '@xsai-ext/providers'
import { providers as fallbackProviders } from '@xsai-ext/providers-data'

const providers = await fetchCatalog()
  .then(res => (res.notModified ? fallbackProviders : res.providers))
  .catch(() => fallbackProviders)
```

## Build

```sh
# Fetch the latest models.dev v2 catalog and generate dist/
pnpm --filter @xsai-ext/providers-data build

# Or build from a local catalog JSON file
pnpm --filter @xsai-ext/providers-data build ./api.json
```
