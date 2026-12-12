import process from 'node:process'

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'

import { CATALOG_URL } from '@xsai-ext/providers/core'

import {
  buildCatalogData,
  DEFAULT_TYPES,
  renderFullModule,
  renderFullTypes,
  renderIndexModule,
  renderIndexTypes,
  renderProviderModule,
  renderProviderTypes,
} from '../src/generate'

const loadCatalog = async (input?: string): Promise<unknown> => {
  if (input !== undefined)
    return JSON.parse(await readFile(input, 'utf8'))

  const url = new URL(CATALOG_URL)
  url.searchParams.set('type', DEFAULT_TYPES.join(','))
  const response = await fetch(url)
  if (!response.ok)
    throw new Error(`Failed to fetch ${url.toString()}: HTTP ${response.status}`)
  return response.json()
}

const rawCatalog = await loadCatalog(process.argv.at(2))
const providers = buildCatalogData(rawCatalog)
const providerIds = Object.keys(providers)

const distDir = new URL('../dist/', import.meta.url)
const providersDir = new URL('providers/', distDir)

await rm(distDir, { force: true, recursive: true })
await mkdir(providersDir, { recursive: true })

await Promise.all([
  ...Object.values(providers).flatMap(provider => [
    writeFile(new URL(`${provider.id}.js`, providersDir), renderProviderModule(provider)),
    writeFile(new URL(`${provider.id}.d.ts`, providersDir), renderProviderTypes(provider)),
  ]),
  writeFile(new URL('full.js', distDir), renderFullModule(providerIds)),
  writeFile(new URL('full.d.ts', distDir), renderFullTypes(providers)),
  writeFile(new URL('index.js', distDir), renderIndexModule(providerIds)),
  writeFile(new URL('index.d.ts', distDir), renderIndexTypes()),
])

const modelCount = Object.values(providers).reduce((sum, provider) => sum + Object.keys(provider.models).length, 0)
console.log(`Built @xsai-ext/providers-data: ${providerIds.length} providers, ${modelCount} models.`)
