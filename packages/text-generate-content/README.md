# @xsai/text-generate-content

<!-- automd:file src="/docs/snippets/text-generate-content.md" -->

```sh
pnpm add @xsai/text @xsai/text-generate-content
```

```ts
import { generateText } from '@xsai/text'
import { generateContent } from '@xsai/text-generate-content'

const model = generateContent({
  apiKey: process.env.GEMINI_API_KEY,
  baseURL: 'https://generativelanguage.googleapis.com/v1beta/',
  model: 'gemini-helium',
})

const { text } = await generateText(model, {
  input: 'Say hello.',
})
console.log(text)
```

<!-- /automd -->

Read the [documentation](https://xsai.js.org/text/adapters).
