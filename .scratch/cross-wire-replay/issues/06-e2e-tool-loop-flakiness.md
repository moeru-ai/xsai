# Local Ollama e2e cases fail often in CI

Parent: ../map.md
Type: research
Labels: needs-triage
Status: open

## Observation

The `check` workflow runs `pnpm test:e2e` against local Ollama with `qwen3.5:0.8b` and a 120-second test timeout.
Of the last 93 finished `check` runs (2026-10-07 to 2026-12-15), 40 failed. 37 of these failed in `pnpm test:e2e`, 1 in `pnpm test`, and 1 in `pnpm build`.

Failure rate by month: October 8 of 27, November 15 of 30, December 17 of 36.

Failed e2e cases in those 37 runs:

| Case | Failures |
| --- | --- |
| Messages: continues a manual tool loop | 17 |
| Responses: continues a manual tool loop | 12 |
| Chat: continues a manual tool loop | 7 |
| Chat: streams a response | 7 |
| Responses: streams a response | 4 |
| Messages: streams a response | 4 |
| decide: Chat Completions model | 2 |

Causes: 22 test timeouts at 120 seconds, and about 30 tool loop answers that do not contain the tool result. No request was rejected by Ollama.

A local run of the tool loop case 3 times per wire passed 9 of 9 on `main` and 6 of 9 on #365. The sample is too small to show that #365 changed the rate.

## Questions

- Is the tool loop assertion (the answer must contain the exact tool result) too strict for a 0.8B model?
- Does the CI runner need a longer timeout, a smaller `maxOutputTokens`, or thinking turned off, to stop the timeouts?
