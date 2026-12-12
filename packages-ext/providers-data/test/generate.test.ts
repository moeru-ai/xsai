/* eslint-disable no-template-curly-in-string */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { resolveRoute } from '@xsai-ext/providers/core'
import { describe, expect, it, vi } from 'vitest'

import { buildDist } from '../src/build'
import {
  buildProvidersData,
  renderFullModule,
  renderFullTypes,
  renderIndexModule,
  renderIndexTypes,
  renderProviderModule,
  renderProviderTypes,
  verifyProvidersData,
} from '../src/generate'

const rawModel = (id: string, api: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  api,
  description: `Description for ${id}`,
  id,
  name: id,
  type: 'chat',
  ...extra,
})

const validCatalog = {
  'anthropic': {
    env: ['ANTHROPIC_API_KEY'],
    id: 'anthropic',
    models: {
      'claude-4': rawModel('claude-4', { messages: { base_url: 'https://api.anthropic.com/v1' } }),
    },
    name: 'Anthropic',
  },
  'deepseek': {
    env: ['DEEPSEEK_API_KEY'],
    id: 'deepseek',
    models: {
      'deepseek-chat': rawModel('deepseek-chat', { 'chat-completions': { base_url: 'https://api.deepseek.com' } }),
    },
    name: 'DeepSeek',
  },
  'google': {
    env: ['GEMINI_API_KEY'],
    id: 'google',
    models: {
      'gemini-2.5': rawModel('gemini-2.5', { 'chat-completions': { base_url: 'https://generativelanguage.googleapis.com/v1beta/openai' } }),
    },
    name: 'Google',
  },
  'openai': {
    env: ['OPENAI_API_KEY'],
    id: 'openai',
    models: {
      'gpt-5': rawModel('gpt-5', {
        'chat-completions': { base_url: 'https://api.openai.com/v1' },
        'responses': { base_url: 'https://api.openai.com/v1' },
      }),
    },
    name: 'OpenAI',
  },
  'opencode-go': {
    env: ['OPENCODE_API_KEY'],
    id: 'opencode-go',
    models: {
      'claude-4': rawModel('claude-4', { messages: { base_url: 'https://opencode.ai/inference/go/anthropic/v1' } }),
    },
    name: 'OpenCode Go',
  },
  'openrouter': {
    env: ['OPENROUTER_API_KEY'],
    id: 'openrouter',
    models: {
      'openai/gpt-5': rawModel('openai/gpt-5', { 'chat-completions': { base_url: 'https://openrouter.ai/api/v1' } }),
    },
    name: 'OpenRouter',
  },
}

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

  it('normalizes catalog without descriptions and applies built-in patches', () => {
    const providers = buildProvidersData(rawCatalog)

    expect(Object.keys(providers)).toEqual(['azure', 'opencode'])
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
      variables: { OPENCODE_SESSION: 's-123' },
    })
    expect(opencodeRoute.options).toEqual({
      apiKey: 'oc-key',
      baseURL: 'https://opencode.ai/zen/v1/',
      headers: { 'x-opencode-session': 's-123' },
      model: 'claude-4',
    })
  })

  it('preserves upstream auth and query fields over default patches', () => {
    const providers = buildProvidersData({
      azure: {
        env: [],
        id: 'azure',
        models: {
          'gpt-5': rawModel('gpt-5', {
            responses: {
              auth: { header: 'x-upstream-auth', prefix: 'Custom ' },
              base_url: 'https://${resource}.openai.azure.com/openai/v1/',
              query: { 'api-version': '2026-01-01' },
            },
          }),
        },
        name: 'Azure',
      },
    })

    expect(providers.azure.models['gpt-5'].routes.responses?.auth).toEqual({
      header: 'x-upstream-auth',
      prefix: 'Custom ',
    })
    expect(providers.azure.models['gpt-5'].routes.responses?.query).toEqual({
      'api-version': '2026-01-01',
    })
  })

  it('renders ESM modules and thin declaration files without duplicating data in full.js', () => {
    const providers = buildProvidersData(rawCatalog)
    const ids = Object.keys(providers)

    expect(renderProviderModule(providers.azure)).toBe(`export default ${JSON.stringify(providers.azure)}\n`)
    expect(renderProviderTypes(providers.azure)).toContain('declare const provider: Provider<{\n  text: "gpt-5"\n}>')
    expect(renderProviderTypes({ env: [], id: 'empty', models: {}, name: 'Empty' }))
      .toContain('declare const provider: Provider<{}>')

    const fullJs = renderFullModule(ids)
    expect(fullJs).toContain('import p0 from \'./providers/azure.js\'')
    expect(fullJs).toContain('"azure": p0,')
    const fullDts = renderFullTypes(providers)
    expect(fullDts).toContain('export type ProviderId = "azure" | "opencode"')
    expect(fullDts).toContain('"azure": typeof p0')
    expect(fullDts).toContain('readonly [providersBulk]?: true')

    expect(renderIndexModule(ids)).toContain('export const providerIds = ["azure","opencode"]')
    expect(renderIndexTypes()).toContain('export declare const providers: Providers')
  })

  it('verifies key providers and fails when required providers or routes are missing', () => {
    const valid = buildProvidersData(validCatalog)
    expect(() => verifyProvidersData(valid)).not.toThrow()

    const missingOpenAI = { ...valid }
    delete missingOpenAI.openai
    expect(() => verifyProvidersData(missingOpenAI)).toThrow('missing required provider "openai"')

    const brokenAnthropic = {
      ...valid,
      anthropic: { ...valid.anthropic, defaults: undefined },
    }
    expect(() => verifyProvidersData(brokenAnthropic)).toThrow('provider "anthropic" is missing default "messages" route')
  })

  it('caches ETag and raw JSON, rebuilds from cache on 304, and falls back to previous build on errors or failed verification', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'xsai-providers-data-'))
    const distDir = join(dir, 'dist')
    const cacheDir = join(dir, 'cache')
    const etagFile = join(cacheDir, 'etag')

    try {
      // Initial build fails with no previous dist -> throws.
      const failingFetch = vi.fn(async () => new Response('', { status: 503 }))
      await expect(buildDist({ cacheDir, distDir, fetch: failingFetch })).rejects.toThrow('HTTP 503')

      // Successful build writes dist and caches ETag + raw JSON.
      const okFetch = vi.fn(async () => Response.json(validCatalog, { headers: { etag: '"v1"' } }))
      const first = await buildDist({ cacheDir, distDir, fetch: okFetch })
      expect(first).toEqual({ cached: false, etag: '"v1"', modelCount: 6, providerCount: 6, status: 'built' })
      expect((await readFile(etagFile, 'utf8')).trim()).toBe('"v1"')
      const initialIndex = await readFile(join(distDir, 'index.js'), 'utf8')

      // Second build receives 304 -> regenerates dist from cached raw JSON.
      await rm(distDir, { force: true, recursive: true })
      const requests: Request[] = []
      const notModifiedFetch = vi.fn(async (req: Request) => {
        requests.push(req)
        return new Response(null, { status: 304 })
      })
      const second = await buildDist({ cacheDir, distDir, fetch: notModifiedFetch })
      expect(second).toEqual({ cached: true, etag: '"v1"', modelCount: 6, providerCount: 6, status: 'built' })
      expect(requests[0].headers.get('if-none-match')).toBe('"v1"')
      expect(await readFile(join(distDir, 'index.js'), 'utf8')).toBe(initialIndex)

      // Third build returns broken catalog -> verification fails, falls back to previous dist.
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const brokenFetch = vi.fn(async () => Response.json({ broken: validCatalog.google }, { headers: { etag: '"v2"' } }))
      const third = await buildDist({ cacheDir, distDir, fetch: brokenFetch })
      expect(third).toEqual({ status: 'fallback' })
      expect(warn).toHaveBeenCalled()
      expect(await readFile(join(distDir, 'index.js'), 'utf8')).toBe(initialIndex)
      expect((await readFile(etagFile, 'utf8')).trim()).toBe('"v1"')
      warn.mockRestore()
    }
    finally {
      await rm(dir, { force: true, recursive: true })
    }
  })
})
