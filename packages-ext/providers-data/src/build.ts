import type { Fetch, Provider } from '@xsai-ext/providers/core'

import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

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
  cacheDir: string
  distDir: string
  fetch?: Fetch
  inputFile?: string
  verify?: boolean
}

export type BuildDistResult
  = | { cached?: boolean, etag?: string, modelCount: number, providerCount: number, status: 'built' }
    | { status: 'fallback' }

const exists = async (path: string): Promise<boolean> =>
  access(path).then(() => true, () => false)

const readText = async (path: string): Promise<string | undefined> =>
  readFile(path, 'utf8').catch(() => undefined)

const readTrimmed = async (path: string): Promise<string | undefined> => {
  const text = (await readText(path))?.trim()
  return text != null && text !== '' ? text : undefined
}

const writeCache = async (cacheDir: string, rawText: string, etag?: string): Promise<void> => {
  await mkdir(cacheDir, { recursive: true })
  await writeFile(join(cacheDir, 'raw.json'), rawText)
  if (etag != null)
    await writeFile(join(cacheDir, 'etag'), `${etag}\n`)
  else
    await rm(join(cacheDir, 'etag'), { force: true })
}

const writeDist = async (distDir: string, providers: Record<string, Provider>): Promise<void> => {
  const providerIds = Object.keys(providers)
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const tmpDir = `${distDir}.tmp-${suffix}`
  const backupDir = `${distDir}.bak-${suffix}`
  const providersDir = join(tmpDir, 'providers')

  await mkdir(providersDir, { recursive: true })
  let backedUp = false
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
    if (await exists(distDir)) {
      await rename(distDir, backupDir)
      backedUp = true
    }
    await rename(tmpDir, distDir)
    if (backedUp)
      await rm(backupDir, { force: true, recursive: true })
  }
  catch (error) {
    if (backedUp && !(await exists(distDir)))
      await rename(backupDir, distDir).catch(() => {})
    await rm(tmpDir, { force: true, recursive: true })
    throw error
  }
}

const fetchRemoteModelsDev = async (
  etag: string | undefined,
  fetchFn: Fetch,
): Promise<{ etag?: string, notModified: false, rawText: string } | { etag?: string, notModified: true }> => {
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
    rawText: await response.text(),
  }
}

const emitDist = async (distDir: string, raw: unknown, verify: boolean): Promise<{ modelCount: number, providerCount: number }> => {
  const providers = buildProvidersData(raw)
  if (verify)
    verifyProvidersData(providers)
  await writeDist(distDir, providers)
  const providerList = Object.values(providers)
  const modelCount = providerList.reduce((sum, p) => sum + Object.keys(p.models).length, 0)
  return { modelCount, providerCount: providerList.length }
}

export const buildDist = async (options: BuildDistOptions): Promise<BuildDistResult> => {
  const { cacheDir, distDir, fetch: fetchFn = fetch, inputFile, verify = inputFile == null } = options
  const hasPreviousBuild = await exists(join(distDir, 'index.js'))

  if (inputFile != null) {
    const counts = await emitDist(distDir, JSON.parse(await readFile(inputFile, 'utf8')), verify)
    await rm(cacheDir, { force: true, recursive: true })
    return { ...counts, status: 'built' }
  }

  try {
    const cachedRaw = await readText(join(cacheDir, 'raw.json'))
    const cachedEtag = cachedRaw == null ? undefined : await readTrimmed(join(cacheDir, 'etag'))
    const fetched = await fetchRemoteModelsDev(cachedEtag, fetchFn)
    const rawText = fetched.notModified ? cachedRaw : fetched.rawText
    if (rawText == null)
      throw new Error('Unexpected HTTP 304 without cached models.dev data')

    const counts = await emitDist(distDir, JSON.parse(rawText), verify)
    if (!fetched.notModified)
      await writeCache(cacheDir, fetched.rawText, fetched.etag)
    return { cached: fetched.notModified, etag: fetched.etag, ...counts, status: 'built' }
  }
  catch (error) {
    if (hasPreviousBuild) {
      console.warn(`Failed to rebuild @xsai-ext/providers-data, keeping previous build: ${error instanceof Error ? error.message : String(error)}`)
      return { status: 'fallback' }
    }
    throw error
  }
}
