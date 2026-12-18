# xsschema

<!-- automd:file src="/docs/snippets/xsschema.md" -->

```sh
pnpm add xsschema zod
```

```ts
import { toJsonSchema } from 'xsschema'

import * as z from 'zod'

const schema = z.object({ name: z.string() })

console.log(await toJsonSchema(schema))
```

<!-- /automd -->

Read the [documentation](https://xsai.js.org/xsschema).
