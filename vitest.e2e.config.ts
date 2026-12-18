import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    env: {
      XSAI_E2E_BASE_URL: 'http://localhost:11434/v1/',
      XSAI_E2E_MODEL: 'qwen3.5:0.8b',
      XSAI_E2E_MODEL_DECISION: 'tev1:0.8b',
      XSAI_E2E_MODEL_EMBED: 'qwen3-embedding:0.6b',
    },
    fileParallelism: false,
    include: ['packages/**/e2e/**/*.test.ts'],
    // Small model answers vary between runs on CPU runners. Wire errors repeat on retry, so one retry does not hide them.
    retry: 1,
    testTimeout: 120_000,
  },
})
