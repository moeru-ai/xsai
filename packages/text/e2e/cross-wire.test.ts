import type { LanguageModel } from '../src'
import type { E2EOptions } from '../test/test-utils'

import { describe, it } from 'vitest'

import { chat } from '../../text-chat/src'
import { messages } from '../../text-messages/src'
import { responses } from '../../text-responses/src'
import { e2eModel, expectWeatherAnswer, weatherToolCallHistory } from '../test/test-utils'

const wires: Record<string, { model: LanguageModel, options: E2EOptions }> = {
  chat: { model: e2eModel(chat), options: { reasoningEffort: 'none' } },
  messages: { model: e2eModel(messages), options: { providerOptions: { messages: { thinking: { type: 'disabled' } } } } },
  responses: { model: e2eModel(responses), options: { reasoningEffort: 'none' } },
}

const pairs = Object.keys(wires).flatMap(from => Object.keys(wires).filter(to => to !== from).map(to => [from, to] as const))

describe('cross-wire e2e', () => {
  it.each(pairs)('continues a %s tool call on %s', async (from, to) => {
    const input = await weatherToolCallHistory(wires[from].model, wires[from].options)
    await expectWeatherAnswer(wires[to].model, wires[to].options, input)
  })
})
