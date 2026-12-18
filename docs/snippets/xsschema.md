```sh
pnpm add xsschema zod
```

```ts
import { toJsonSchema } from 'xsschema'

import * as z from 'zod'

const schema = z.object({ name: z.string() })

console.log(await toJsonSchema(schema))
```
