import type { Fetch, Provider } from '@xsai-ext/providers/core'

import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { MODELS_DEV_URL } from '@xsai-ext/providers/core'

import {
  buildProvidersData,
  DEFAULT_TYPES,
  renderFullModule,
  renderFullTypes,
  renderIndexModule,
  renderIndexTypes,
  renderProviderModule,
  renderProviderTypes,
  verifyProvidersData,
} from './generate'

export interface BuildDistOptions {
  distDir: string
  etagFile: string
  fetch?: Fetch
  inputFile?: string
  verify?: boolean
}

export type BuildDistResult
  = | { etag?: string, modelCount: number, providerCount: number, status: 'built' }
    | { etag?: string, status: 'skipped' }
    | { status: 'fallback' }

const exists = async (path: string): Promise<boolean> =>
  access(path).then(() => true, () => false)

const readEtag = async (path: string): Promise<string | undefined> =>
  readFile(path, 'utf8').then(text => text.trim() || undefined, () => undefined)

const writeDist = async (distDir: string, providers: Record<string, Provider>): Promise<void> => {
  const providerIds = Object.keys(providers)
  const tmpDir = `${distDir}.tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const providersDir = join(tmpDir, 'providers')

  await mkdir(providersDir, { recursive: true })
  try {
    await Promise.all([
      ...Object.values(providers).flatMap(provider => [
        writeFile(join(providersDir, `${provider.id}.js`), renderProviderModule(provider)),
        writeFile(join(providersDir, `${provider.id}.d.ts`), renderProviderTypes(provider)),
      ]),
      writeFile(join(tmpDir, 'full.js'), renderFullModule(providerIds)),
      writeFile(join(tmpDir, 'full.d.ts'), renderFullTypes(providers)),
      writeFile(join(tmpDir, 'index.js'), renderIndexModule(providerIds)),
      writeFile(join(tmpDir, 'index.d.ts'), renderIndexTypes()),
    ])
    await rm(distDir, { force: true, recursive: true })
    await rename(tmpDir, distDir)
  }
  catch (error) {
    await rm(tmpDir, { force: true, recursive: true })
    throw error
  }
}

const fetchRemoteModelsDev = async (
  etag: string | undefined,
  fetchFn: Fetch,
): Promise<{ etag?: string, notModified: false, raw: unknown } | { etag?: string, notModified: true }> => {
  const url = new URL(MODELS_DEV_URL)
  url.searchParams.set('type', DEFAULT_TYPES.join(','))
  const request = new Request(url, {
    headers: etag == null ? undefined : { 'If-None-Match': etag },
  })
  const response = await fetchFn(request)
  if (response.status === 304)
    return { etag, notModified: true }
  if (!response.ok)
    throw new Error(`Failed to fetch ${url.toString()}: HTTP ${response.status}`)
  return {
    etag: response.headers.get('etag') ?? undefined,
    notModified: false,
    raw: await response.json(),
  }
}

export const buildDist = async (options: BuildDistOptions): Promise<BuildDistResult> => {
  const { distDir, etagFile, fetch: fetchFn = fetch, inputFile, verify = inputFile == null } = options
  const hasPreviousBuild = await exists(join(distDir, 'index.js'))

  if (inputFile != null) {
    const raw: unknown = JSON.parse(await readFile(inputFile, 'utf8'))
    const providers = buildProvidersData(raw)
    if (verify)
      verifyProvidersData(providers)
    await writeDist(distDir, providers)
    await rm(etagFile, { force: true })
    const providerIds = Object.keys(providers)
    const modelCount = Object.values(providers).reduce((sum, p) => sum + Object.keys(p.models).length, 0)
    return { modelCount, providerCount: providerIds.length, status: 'built' }
  }

  try {
    const cachedEtag = hasPreviousBuild ? await readEtag(etagFile) : undefined
    const fetched = await fetchRemoteModelsDev(cachedEtag, fetchFn)
    if (fetched.notModified)
      return { etag: cachedEtag, status: 'skipped' }

    const providers = buildProvidersData(fetched.raw)
    if (verify)
      verifyProvidersData(providers)
    await writeDist(distDir, providers)
    if (fetched.etag != null) {
      await mkdir(dirname(etagFile), { recursive: true })
      await writeFile(etagFile, `${fetched.etag}\n`)
    }
    else {
      await rm(etagFile, { force: true })
    }
    const providerIds = Object.keys(providers)
    const modelCount = Object.values(providers).reduce((sum, p) => sum + Object.keys(p.models).length, 0)
    return { etag: fetched.etag, modelCount, providerCount: providerIds.length, status: 'built' }
  }
  catch (error) {
    if (hasPreviousBuild) {
      console.warn(`Failed to rebuild @xsai-ext/providers-data, keeping previous build: ${error instanceof Error ? error.message : String(error)}`)
      return { status: 'fallback' }
    }
    throw error
  }
}
