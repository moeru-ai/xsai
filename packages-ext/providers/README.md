# @xsai-ext/providers

<!-- automd:file src="/docs/snippets/providers.md" -->

```sh
pnpm add xsai @xsai-ext/providers @xsai-ext/providers-data
```

```ts
import openaiData from '@xsai-ext/providers-data/openai'

import { createProvider } from '@xsai-ext/providers'
import { generateText } from 'xsai'

const { text } = createProvider(openaiData, {
  apiKey: process.env.OPENAI_API_KEY,
})

const { text: reply } = await generateText(text('gpt-5'), {
  input: 'Say hello.',
})
console.log(reply)
```

<!-- /automd -->

Read the [documentation](https://xsai.js.org/providers).
