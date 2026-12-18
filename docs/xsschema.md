# xsschema

`xsschema` converts schemas to JSON Schema and validates data with them.
The two jobs are separate.
Validation works with any library that implements [Standard Schema](https://standardschema.dev).
Conversion needs native Standard JSON Schema support or a converter for the library.

<!-- @include: ./snippets/xsschema.md -->

xsAI accepts schemas from libraries with native Standard JSON Schema support directly, for example in [`tool()`](/text/tools).
Use xsschema for libraries without it.

```ts
import { toJsonSchema } from 'xsschema'

import * as z from 'zod'

const inputSchema = await toJsonSchema(z.object({ city: z.string() }))
```

## Reference

`toJsonSchema(schema, options?)` returns `Promise<JsonSchema>`.

- `mode` selects the side of the schema. `'input'` describes the data that validation accepts, and is the default. `'output'` describes the data that validation returns. The two sides differ when the schema transforms values, coerces them, or fills in defaults.
- `target` selects the JSON Schema version: `'draft-07'`, `'draft-2020-12'`, or `'openapi-3.0'`. The default is `'draft-07'`. The return type is `JsonSchema` for every target.

If the schema exposes `~standard.jsonSchema`, the function calls its `input` or `output` method with the target.
Otherwise, it loads the converter for `~standard.vendor`.
It rejects when the converter package is missing, the library cannot express the schema, or the library does not support the target.

```ts
import * as z from 'zod'

const schema = z.object({ count: z.string().pipe(z.coerce.number()) })

await toJsonSchema(schema) // count: { type: 'string' }
await toJsonSchema(schema, { mode: 'output' }) // count: { type: 'number' }
```

`validate(schema, input)` returns a promise for the output type of the schema.
If validation reports issues, it throws an `Error` with the issues as JSON.
It returns the transformed value when the schema transforms its input.

`jsonSchema(schema)` returns the JSON Schema object that you pass in, unchanged.
It validates neither data nor the schema.

`strictJsonSchema(schema)` returns a copy with `additionalProperties: false`, applied recursively to directly nested object properties.
It does not visit array items, unions, or references, and it does not make properties required.

| Library | Required packages | Targets |
| --- | --- | --- |
| Native Standard JSON Schema, for example Zod 4.2 and later or ArkType | The library itself. | Set by the library. |
| Zod 4 and Zod Mini | `zod`. | All. |
| Zod 3 | `zod` and `zod-to-json-schema`. | `draft-07`, `openapi-3.0`. |
| Valibot | `valibot` and `@valibot/to-json-schema` 1.5 or later. | All. |
| Effect Schema | `effect` 3.19 or later. | `draft-07`, `draft-2020-12`. |
| Sury | `sury`. | `draft-07`. |

In output mode, Zod 3 leaves the output of a transform unconstrained, because the transform's return type is not known.

Support for a library does not mean that JSON Schema can express all of its features.
No function in this package sends a request or takes an `AbortSignal`.

The types are `Schema` (`StandardSchemaV1`), `SchemaWithJson` (`StandardJSONSchemaV1`), and `JsonSchema` (`JSONSchema7`).
`Infer` and `InferIn` are deprecated aliases of the Standard Schema inference types.

### Errors

If conversion reports a missing package, install the converter from the table and run it again.
If conversion reports an unsupported target, use a target from the table.
If the library has no native support and no converter, conversion rejects.
Use a supported library, or pass a JSON Schema directly.
Validation still works with any Standard Schema library.
