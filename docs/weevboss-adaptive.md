# Adaptive reasoning and shared recall

Only weevboss uses this policy. Project sessions retain their own models, settings, restrictions, identities and scheduler ownership. No routing model, paid Fast mode, new provider connection or Tempo setting is involved.

The account's supported catalog supplies Codex choices; its best ranked listed model is the default. Claude uses its configured family alias. A model explicitly selected in the app stays selected. The main thread's existing reasoning row offers **Adaptive**. A fixed effort returns to manual reasoning; existing saved choices remain manual until the person selects Adaptive. Settings apply to future turns and read back through the normal controls. Main controls accept an optional engine target, and GET supports `?engine=claude|codex`: this reads or saves that engine’s future choices without selecting it or starting a turn. Project-session controls do not gain adaptive routing.

| Request | Claude | Codex |
| --- | --- | --- |
| Ordinary conversation and unambiguous routine state | medium | medium |
| Complex decisions, ambiguous fragments, corrections, multi-intent dictation and unknown requests | high | high |
| Explicit deep analysis or proof | max | xhigh |

An unavailable explicit choice is retained and refused, never silently replaced. Automatic effort also refuses an unsupported level. A native thread's existing verified settings are reused when fresh; changed settings must pass provider readback. A pending turn or queued submission is not silently assigned a different automatic setting. The existing engine and quota authorization boundary remains in charge of provider routing.

## One durable view

Claude's bounded journal and summary ladder now also import the recorded messages of Codex's orchestrator threads. Imports preserve source thread and message ids, author, direct-user role and recorded origin. Project transcripts are excluded. Originals are untouched; private journal ids let `weevils recall` reopen the exact imported exchange after restart or compaction. Torn journal tails are retained and separated from subsequent valid entries. Late imports invalidate the stable prefix.

Both engines receive the same frozen personality instructions, durable memory, recent decisions, bounded relevant knowledge, ledger, recent exchanges and timestamped verified state. The logical input and shared view remain immutable across a counterpart retry; later messages are separate owned operations. Claude reuses the saved stable prefix and Codex receives the same bounded content inside its hidden input block. Codex receives it on native sends, pane sends, first launch and resume. Initial bounded input travels through a private file to avoid tmux's argument limit. Codex retains its native resumed history in addition to the current bounded view; weevils does not clear or replace that thread. Provider compaction and long-thread latency therefore still need live quality measurements. The current input and live evidence supersede historical summaries and unverified completion claims.

Summary generation runs between messages, outside input preparation. The existing startup ahead of input, pre-read ChatGPT conversation and live search evidence remain in place. A correction that arrives during preparation is combined before transport, retaining each original delivery and capture id. Signed coordination stays isolated from human bursts.

Before transport, queued launches reserve a durable identity. A lost acknowledgement holds that identity for exact recorded-input reconciliation; it never creates another worker automatically. If that evidence never appears, the queue remains uncertain for inspection. Queue acceptance is never completion. `weevils send __main` uses the ordinary signed main route without depending on an engine session id.

## Main operation and provider ownership

With THREADS and stateless boss turns enabled, one main-operation owner consumes the existing durable boss queue for either engine. One account-aware ProviderHealth instance and file supplies facts through BossProviderRouting; one serialized health-only pump runs. Legacy Relay is neither started nor installed in that mode. Ordinary Threads leases, automation owners and SideTalks keep their own dispatchers. This change does not integrate a separate inline worker.

Each request retains its exact originals, trusted author and origin, request/run ids, restrictions and cancellation generation. Immutable attempt records capture the actual launch account, configuration, model, effort and provider input before transport. Unknown identities, existing unbound queue entries and ambiguous acknowledgements stay pending. Only the exact native terminal turn or the owned one-shot child's close event proves source termination; partial text never proves completion. A final synchronous native guard rechecks current authority after all setup awaits. Cancelled native entries are removed only with the canonical delivery prefix, exact thread/input and persisted native queued-submission receipt, through the supported queue control with readback. Missing or foreign keys, missing receipts and mismatched entries stay untouched.

A different engine requires a durable explicit decision or applicable saved confirmed-quota permission. One counterpart attempt is allowed only after the owner has recorded the failure, the canonical health writer has durably acknowledged that exact unrecovered account stop, and source termination is positive. Stale observations, revoked permission, pins, off/disconnected engines and ownership changes cannot authorize a switch. Lost health acknowledgements redrive the same event; newer recovery invalidates the old switch right. Account changes never relabel a late failure or rotate another account automatically. An unrelated quota reading cannot upgrade the scope or reset of an attempt's error. Claude one-shot failures use rejected structured rate-limit events captured after the owned input and tied to the same session and failed result. Explicit session/week buckets or included-usage exhaustion are account scope; model buckets remain model scope. Native and terminal Codex require the explicit structured usage-limit code from the selected turn. Warning, generic throttling, unrelated results and missing scope remain pending. New requests may separately use a current confirmed account block under the saved policy.

Private operation bodies are immutable files referenced by an atomic checksummed index. Updating one operation does not rewrite historical contexts. Version-one records migrate on their next write. Exact input proof restores derived author metadata without altering provider originals; append-only journal corrections invalidate old summaries and label incomplete output until terminal success.

## Safe activation and rollback

Activation requires coordinated frontend completion, the intended integrated revision, green checks, an idle main lane and empty native pending queue. Never restart through active conversations or claim activation from queue acceptance. Existing manual choices remain manual; inspect both engines through normal model controls and read back any authorized future-turn choice.

The account health file retains nested version-two history and includes conservative top-level totals understood by the previous backend. That previous writer preserves the nested history. On returning to the account-aware backend, changed legacy totals become unbound evidence requiring fresh scoped reads; they cannot clear an account stop. A frozen previous-reader fixture tests the round trip. Roll back the source revision only during another coordinated idle window, preserve private data, and verify the actual served revision and controls. Never restore an older health or operation file over newer evidence.

## Measurements and limits

`performance.jsonl` in the private boss directory records structural preparation, queue, settings and handoff timings. Claude's first emitted draft is a server observation, not proof of useful text or browser display. No prompt, reply or tool argument is logged there.

`node scripts/boss-profile.ts --since <ISO date> --claude <directory> --codex <file-or-directory>` passively aggregates existing transcripts by provider and conservative complexity. It reports sample counts and p50/p95 for first recorded text, last recorded text, recorded completion when available, tool intervals and call counts. No tasks are sent and no text, source ids or paths are exported. First recorded text can be commentary. Missing completion, browser display and inference-only timings remain unmeasured. Traffic is observational; it is not a matched before/after quality experiment.

Use replay tests for policy, recall, privacy, restart, duplicate delivery, uncertain acknowledgement, readback and correction races. Use natural authorized traffic for provider latency and answer quality. Synthetic timings cannot establish the 2–5 second target for a meaningful live answer.
