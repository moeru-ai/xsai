import type { HttpOptions } from '@xsai/shared'

import type { AssistantMessageContent, ExecutableTool, LanguageModel, LanguageModelOptions, Message, StepEndEvent, StepStatus, TextDeltaEvent, TextEvent, ToolCallDeltaEvent, ToolCallPart } from '../src'

import { env } from 'node:process'

import { expect } from 'vitest'

import { generateText, maxSteps } from '../src'

const sse = (lines: string[]): Response => {
  const stream = new ReadableStream<string>({
    start: (controller) => {
      for (const line of lines)
        controller.enqueue(line)
      controller.close()
    },
  })
  return new Response(stream.pipeThrough(new TextEncoderStream()))
}

export const captureRequests = (terminalData = '[DONE]'): { bodies: Record<string, unknown>[], fetch: NonNullable<HttpOptions['fetch']> } => {
  const bodies: Record<string, unknown>[] = []
  const mockFetch = async (request: Request) => {
    bodies.push(JSON.parse(await request.text()) as Record<string, unknown>)
    return sse([`data: ${terminalData}\n\n`])
  }
  return { bodies, fetch: mockFetch }
}

const readEvents = async (stream: ReadableStream<TextEvent>): Promise<TextEvent[]> => {
  const events: TextEvent[] = []
  for await (const event of stream)
    events.push(event)
  return events
}

const parseWeatherInput = (input: unknown): { location: string } => {
  if (typeof input !== 'object' || input === null || !('location' in input) || typeof input.location !== 'string')
    throw new TypeError('Expected tool input to contain a string location')
  return { location: input.location }
}

const textOf = (events: readonly TextEvent[]): string => events
  .filter((event): event is TextDeltaEvent => event.type === 'text.delta')
  .map(event => event.delta)
  .join('')

const stepEndOf = (events: readonly TextEvent[], statuses: readonly StepStatus[] = ['completed']): StepEndEvent => {
  const stepEnd = events.find((event): event is StepEndEvent => event.type === 'step.end')
  expect(stepEnd).toBeDefined()
  expect(stepEnd!.error).toBeUndefined()
  expect(statuses).toContain(stepEnd!.status)
  return stepEnd!
}

// Small local models give free-form answers. The tests check that the tool result reached the model,
// not the exact wording, so the result holds a value that a correct answer repeats.
const weatherResult = 'Taipei: sunny, 27°C'
const weatherAnswer = /27/

export const weatherTool: ExecutableTool = {
  description: 'Get the current weather for a city.',
  execute: (input) => {
    parseWeatherInput(input)
    return weatherResult
  },
  inputSchema: {
    schema: {
      properties: { location: { description: 'The city whose weather should be returned.', type: 'string' } },
      required: ['location'],
      type: 'object',
    },
  },
  name: 'get_weather',
}

const weatherQuestion = 'What is the temperature in Taipei right now? Use the get_weather tool.'

/**
 * Options that turn thinking off for the e2e model. Small models can think until the output limit,
 * which makes CI runs slow and the answers less useful.
 */
export type E2EOptions = Pick<LanguageModelOptions, 'providerOptions' | 'reasoningEffort'>

export const e2eModel = <T>(createModel: (options: HttpOptions) => T): T =>
  createModel({ baseURL: env.XSAI_E2E_BASE_URL!, model: env.XSAI_E2E_MODEL! })

/** Runs the first step of the weather tool loop and returns the history that the next step continues. */
export const weatherToolCallHistory = async (model: LanguageModel, options: E2EOptions): Promise<Message[]> => {
  const input: Message[] = [{ content: weatherQuestion, role: 'user' }]
  const events = await readEvents(await model({ ...options, input, maxOutputTokens: 512, toolChoice: 'required', tools: [weatherTool] }))
  const stepEnd = stepEndOf(events)
  const content = stepEnd.message.content as readonly AssistantMessageContent[]
  const toolCallIndex = content.findIndex(part => part.type === 'tool-call')
  const toolCall = content[toolCallIndex] as ToolCallPart | undefined
  const toolCallDeltas = events.filter((event): event is ToolCallDeltaEvent =>
    event.type === 'tool-call.delta' && event.index === toolCallIndex)

  expect(toolCall?.name).toBe(weatherTool.name)
  expect(toolCallDeltas.length).toBeGreaterThan(0)
  expect(toolCallDeltas.every(event => event.callId === toolCall!.callId)).toBe(true)

  const output = await weatherTool.execute(JSON.parse(toolCall!.arguments))
  input.push(stepEnd.message, { content: [{ callId: toolCall!.callId, output, type: 'tool-result' }], role: 'user' })
  return input
}

/** Sends a history that ends with the weather tool result, and checks that the answer uses the result. */
export const expectWeatherAnswer = async (model: LanguageModel, options: E2EOptions, input: Message[]): Promise<void> => {
  const events = await readEvents(await model({ ...options, input, maxOutputTokens: 512, tools: [weatherTool] }))
  stepEndOf(events)
  expect(textOf(events)).toMatch(weatherAnswer)
}

export const languageModelE2ECases = (
  createModel: (options: HttpOptions) => LanguageModel,
  options: E2EOptions,
) => {
  const model = e2eModel(createModel)

  const streamsResponse = async (): Promise<void> => {
    const events = await readEvents(await model({ ...options, input: 'Say hello in one short sentence.', maxOutputTokens: 256 }))

    stepEndOf(events)
    expect(textOf(events).length).toBeGreaterThan(0)
  }

  const continuesManualToolLoop = async (): Promise<void> => {
    await expectWeatherAnswer(model, options, await weatherToolCallHistory(model, options))
  }

  const runsToolLoop = async (): Promise<void> => {
    const result = await generateText(model, { ...options, input: weatherQuestion, maxOutputTokens: 512, stopWhen: maxSteps(4), tools: [weatherTool] })
    const [first] = result.steps

    expect(first?.toolCalls.map(call => call.name)).toContain(weatherTool.name)
    expect(first?.toolResults.length).toBe(first?.toolCalls.length)
    expect(result.steps.length).toBeGreaterThanOrEqual(2)
    expect(result.text).toMatch(weatherAnswer)
    expect(result.totalUsage?.inputTokens).toBeGreaterThan(0)
  }

  // Thinking is on for the first step, and the output limit stops it early. The next step replays
  // the reasoning part to the same endpoint, and the server must accept it.
  const replaysReasoning = async (): Promise<void> => {
    const question = 'What is 17 + 25?'
    const first = stepEndOf(await readEvents(await model({ input: question, maxOutputTokens: 64 })), ['completed', 'incomplete'])

    expect(first.message.content).toContainEqual(expect.objectContaining({ type: 'reasoning' }))

    const events = await readEvents(await model({
      ...options,
      input: [{ content: question, role: 'user' }, first.message, { content: 'Reply with OK.', role: 'user' }],
      maxOutputTokens: 256,
    }))

    stepEndOf(events)
    expect(textOf(events).length).toBeGreaterThan(0)
  }

  return { continuesManualToolLoop, replaysReasoning, runsToolLoop, streamsResponse }
}
