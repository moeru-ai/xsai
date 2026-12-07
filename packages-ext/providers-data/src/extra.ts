import type { Provider } from '@xsai-ext/providers'

/** Local providers that models.dev does not list. */
export const extraProviders: readonly Provider[] = [
  {
    defaults: {
      chat: { baseURL: 'https://api.featherless.ai/v1/' },
    },
    doc: 'https://featherless.ai/models',
    env: ['FEATHERLESS_API_KEY'],
    id: 'featherless',
    models: {},
    name: 'Featherless AI',
  },
  {
    defaults: {
      chat: { baseURL: 'http://localhost:4000/v1/' },
      embeddings: { baseURL: 'http://localhost:4000/v1/' },
    },
    doc: 'https://docs.litellm.ai/docs/proxy/user_keys',
    env: [],
    id: 'litellm',
    models: {},
    name: 'LiteLLM',
  },
  {
    defaults: {
      chat: { baseURL: 'http://localhost:11434/v1/' },
      embeddings: { baseURL: 'http://localhost:11434/v1/' },
    },
    doc: 'https://docs.ollama.com/api/openai-compatibility',
    env: [],
    id: 'ollama',
    models: {},
    name: 'Ollama',
  },
]
