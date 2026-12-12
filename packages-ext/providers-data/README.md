# @xsai-ext/providers-data

Prebuilt offline models.dev v2 provider snapshots for `@xsai-ext/providers`.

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

Read the [documentation](https://xsai.js.org/providers).
