import { describe, it } from 'vitest'

import { languageModelE2ECases } from '../../text/test/test-utils'
import { messages } from '../src'

// Ollama ignores `output_config.effort: none` on this wire, so thinking is turned off here.
const cases = languageModelE2ECases(messages, { providerOptions: { messages: { thinking: { type: 'disabled' } } } })

describe('messages e2e', () => {
  it('streams a response from the local Ollama Messages API', cases.streamsResponse)
  it('continues a manual tool loop with the finish message', cases.continuesManualToolLoop)
  it('runs a tool loop with generateText', cases.runsToolLoop)
  it('replays a reasoning part to the same endpoint', cases.replaysReasoning)
})
