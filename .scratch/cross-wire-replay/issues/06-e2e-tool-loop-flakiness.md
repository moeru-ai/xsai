# Manual tool loop e2e fails more often after the reasoning metadata change

Parent: ../map.md
Type: research
Labels: needs-triage
Status: open

## Observation

The e2e case "continues a manual tool loop with the finish message" runs against local Ollama with `qwen3.5:0.8b`.
On failure, the model answers without the tool result. The request is not rejected.

Three local runs of the case on each of the three wires:

| Revision | Passed |
| --- | --- |
| `main` before #365 | 9 of 9 |
| #365 (`f58c6334`) | 6 of 9: Messages failed twice, Responses once |

CI on #363 also had a Chat timeout, and CI on #365 had a Messages failure.

## Questions

- Which part of the replayed request changed between the two revisions for each wire?
- Does the small model need the replayed reasoning to use the tool result, or is the case too sensitive for a 0.8B model?
