# Cross-wire replay before xsAI 1.0

Status: resolved

## Destination

Make an assistant message from one wire adapter safe to replay on another wire adapter.
Align the public contract so that a later Interactions adapter needs no new generic types.

## Notes

Vercel AI SDK keeps opaque data in the provider namespace of the owning part and skips other reasoning with a warning.
Pydantic AI keeps it on the part with a `provider_name`, replays server ids only to the same endpoint, and signed data to declared-compatible providers.
Neither stores reasoning twice.
Recommended order: 01 → 02 → 03. Issues 04 and 05 are independent.

## Decisions so far

- Adapters set `AssistantMessage.source` to the normalized request URL on the `step.end` message.
- Endpoint-specific data is replayed only on a strict URL match. No compatibility declaration: a caller can rewrite `source` on stored messages.
- Opaque data lives in `providerMetadata.<wire>` on the owning part. No duplicated `ProviderPart`. `ProviderPart.source` is removed.
- Cross-source or source-less messages send only portable data. Opaque data is skipped, not converted to text.
- Reasoning `text` and `summary` are portable. Chat sends them from any source in `reasoning_content`. Messages and Responses skip them because they have no unsigned reasoning field.
- Responses keeps every output item id, `phase` and `status` in Part metadata and replays them unchanged to the same source, as the OpenAI guides require. Shared fields carry no provider ids. (issue 03)

## Not yet specified

None.
