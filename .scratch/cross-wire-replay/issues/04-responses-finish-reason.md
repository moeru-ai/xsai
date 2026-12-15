# Derive finish reason for completed Responses

Parent: ../map.md
Type: task
Labels: ready-for-agent
Status: resolved

## Scope

Chat and Messages set `reason` to `stop` or `tool-calls` on normal completion. Responses sets `reason` only for `incomplete`.
On a `completed` response, set `reason` to `tool-calls` when the output has a `function_call` item, else `stop`.

## Acceptance

- A completed Responses step with a function call ends with `reason: 'tool-calls'`.
- A completed Responses step without a function call ends with `reason: 'stop'`.
- Incomplete reasons do not change.
- Affected tests, type checks and lint pass.

## Answer

Implemented in #363. A completed Responses step ends with `stop`, `tool-calls`, or `refusal`, including a refusal that came only from streamed deltas.
