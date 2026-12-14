# Models

`@xsai/model` lists the models that a service offers and reads their metadata.
It does not send inference requests.
It needs a service with `GET models`.

<!-- @include: ./snippets/model.md -->

Unlike the other factories, `models()` takes no `model` option.
Use `retrieveModel(catalog, { id })` to read one entry.

An ID in the list does not guarantee that the model works with every xsAI operation.

## Reference

`listModels(catalog, options?)` returns `Promise<ModelCatalogEntry[]>`, in the order of the service.
`retrieveModel(catalog, { id, providerOptions?, signal? })` returns `Promise<ModelCatalogEntry>`.
An entry has a string `id` and optional `providerMetadata`.
The adapter maps `created` and `owned_by` to `providerMetadata.models.created` and `providerMetadata.models.ownedBy`.
Other fields of the service's model object, except `object`, go into `providerMetadata.models` unchanged, such as `context_length` or `pricing` from a gateway.

Their type is `unknown` by default.
To type the fields of your service, augment `ModelsEntryMetadata`, as in [module augmentation](/advanced/module-augmentation):

```ts
import { listModels, models } from '@xsai/model'

declare module '@xsai/model' {
  interface ModelsEntryMetadata {
    context_length?: number
  }
}

const entries = await listModels(models({ baseURL: 'https://openrouter.ai/api/v1/' }))
console.log(entries.map(entry => entry.providerMetadata?.models?.context_length))
```

`models({ baseURL, apiKey?, headers?, fetch? })` sends `GET models` for a list and `GET models/{id}` for one entry, with the ID URL-encoded.
It adds no pagination, retries, or caching.
HTTP failures throw `HttpError`, and network failures throw `network-error`.

You can also write a `ModelCatalog` yourself.
It has `list(options?)` and `retrieve(options)`, and each can return a value or a promise.
