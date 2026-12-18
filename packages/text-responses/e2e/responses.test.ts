import { describe, it } from 'vitest'

import { languageModelE2ECases } from '../../text/test/test-utils'
import { responses } from '../src'

const cases = languageModelE2ECases(responses, { reasoningEffort: 'none' })

describe('responses e2e', () => {
  it('streams a response from the local Ollama Responses API', cases.streamsResponse)
  it('continues a manual tool loop with the finish message', cases.continuesManualToolLoop)
  it('runs a tool loop with generateText', cases.runsToolLoop)
  it('replays a reasoning part to the same endpoint', cases.replaysReasoning)
})
