import process from 'node:process'

import { fileURLToPath } from 'node:url'

import { buildDist } from '../src/build'

const distDir = fileURLToPath(new URL('../dist', import.meta.url))
const etagFile = fileURLToPath(new URL('../.cache/etag', import.meta.url))

const result = await buildDist({
  distDir,
  etagFile,
  inputFile: process.argv.at(2),
})

if (result.status === 'skipped')
  console.log(`Skipped @xsai-ext/providers-data build (unchanged, ETag ${result.etag ?? 'none'}).`)
else if (result.status === 'built')
  console.log(`Built @xsai-ext/providers-data: ${result.providerCount} providers, ${result.modelCount} models.`)
