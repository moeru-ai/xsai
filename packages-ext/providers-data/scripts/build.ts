import process from 'node:process'

import { fileURLToPath } from 'node:url'

import { buildDist } from '../src/build'

const distDir = fileURLToPath(new URL('../dist', import.meta.url))
const cacheDir = fileURLToPath(new URL('../.cache', import.meta.url))

const result = await buildDist({
  cacheDir,
  distDir,
  inputFile: process.argv.at(2),
})

if (result.status === 'built')
  console.log(`Built @xsai-ext/providers-data${result.cached === true ? ` (cached, ETag ${result.etag ?? 'none'})` : ''}: ${result.providerCount} providers, ${result.modelCount} models.`)
