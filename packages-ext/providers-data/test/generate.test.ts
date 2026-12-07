/* eslint-disable no-template-curly-in-string */
import { resolveRoute } from '@xsai-ext/providers'
import { describe, expect, it } from 'vitest'

import {
  buildCatalogData,
  renderFullModule,
  renderFullTypes,
  renderIndexModule,
  renderIndexTypes,
  renderProviderModule,
  renderProviderTypes,
} from '../src/generate'
import { applyProviderData } from '../src/patches'

const rawModel = (id: string, api: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  api,
  description: `Description for ${id}`,
  id,
  name: id,
  type: 'chat',
  ...extra,
})

describe('providers-data generation', () => {
  const rawCatalog = {
    azure: {
      doc: 'https://azure.example.com',
      env: ['AZURE_API_KEY'],
      id: 'azure',
      models: {
        'converse-only': rawModel('converse-only', {
          converse: { base_url: 'https://example.com' },
        }),
        'gpt-5': rawModel('gpt-5', {
          converse: { base_url: 'https://example.com' },
          responses: { base_url: 'https://${resource}.openai.azure.com/openai/v1/' },
        }),
      },
      name: 'Azure',
    },
    opencode: {
      doc: 'https://opencode.ai',
      env: ['OPENCODE_API_KEY'],
      id: 'opencode',
      models: {
        'claude-4': rawModel('claude-4', {
          messages: { base_url: 'https://opencode.ai/zen/v1/' },
        }),
      },
      name: 'OpenCode',
    },
  }

  it('normalizes catalog without descriptions, applies declarative patches, and appends extra providers', () => {
    const providers = buildCatalogData(rawCatalog)

    expect(Object.keys(providers)).toEqual(['azure', 'featherless', 'litellm', 'ollama', 'opencode'])
    expect(Object.keys(providers.azure.models)).toEqual(['gpt-5'])
    expect(Object.keys(providers.azure.models['gpt-5'].routes)).toEqual(['responses'])
    expect(providers.azure.models['gpt-5'].description).toBeUndefined()

    const azureRoute = resolveRoute(providers.azure, 'gpt-5', {
      apiKey: 'az-key',
      protocols: ['responses'],
      variables: { resource: 'demo' },
    })
    expect(azureRoute.options).toEqual({
      baseURL: 'https://demo.openai.azure.com/openai/v1/',
      headers: { 'api-key': 'az-key' },
      model: 'gpt-5',
    })

    const opencodeRoute = resolveRoute(providers.opencode, 'claude-4', {
      apiKey: 'oc-key',
      protocols: ['messages'],
      variables: { session: 's-123' },
    })
    expect(opencodeRoute.options).toEqual({
      apiKey: 'oc-key',
      baseURL: 'https://opencode.ai/zen/v1/',
      headers: { 'x-opencode-session': 's-123' },
      model: 'claude-4',
    })
  })

  it('preserves upstream fields over patches and skips extra providers already present upstream', () => {
    const providers = applyProviderData({
      azure: {
        env: [],
        id: 'azure',
        models: {
          'gpt-5': {
            id: 'gpt-5',
            name: 'GPT-5',
            routes: {
              responses: {
                auth: { header: 'x-upstream-auth', prefix: 'Custom ' },
                baseURL: 'https://${resource}.openai.azure.com/openai/v1/',
                protocol: 'responses',
                query: { 'api-version': '2026-01-01' },
              },
            },
            type: 'chat',
          },
        },
        name: 'Azure',
      },
      ollama: {
        env: [],
        id: 'ollama',
        models: {},
        name: 'Upstream Ollama',
      },
    }, {
      extra: [{ env: [], id: 'ollama', models: {}, name: 'Local Ollama' }],
    })

    expect(providers.ollama.name).toBe('Upstream Ollama')
    expect(providers.azure.models['gpt-5'].routes.responses?.auth).toEqual({
      header: 'x-upstream-auth',
      prefix: 'Custom ',
    })
    expect(providers.azure.models['gpt-5'].routes.responses?.query).toEqual({
      'api-version': '2026-01-01',
    })
  })

  it('renders ESM modules and thin declaration files without duplicating data in full.js', () => {
    const providers = buildCatalogData(rawCatalog)
    const ids = Object.keys(providers)

    expect(renderProviderModule(providers.azure)).toBe(`export default ${JSON.stringify(providers.azure)}\n`)
    expect(renderProviderTypes(providers.azure)).toContain('declare const provider: Provider<"gpt-5">')
    expect(renderProviderTypes(providers.ollama)).toContain('declare const provider: Provider<never>')

    const fullJs = renderFullModule(ids)
    expect(fullJs).toContain('import p0 from \'./providers/azure.js\'')
    expect(fullJs).toContain('"azure": p0,')
    expect(renderFullTypes(providers)).toContain('export type ProviderId = "azure" | "featherless" | "litellm" | "ollama" | "opencode"')

    expect(renderIndexModule(ids)).toContain('export const providerIds = ["azure","featherless","litellm","ollama","opencode"]')
    expect(renderIndexTypes()).toContain('export declare const providers: Record<ProviderId, Provider>')
  })
})
