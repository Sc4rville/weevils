# Tempo

Automatic work has one switch: **On / Paused**. On uses the recommended Cruise rhythm; Paused holds new automatic
work. A person's explicit Start now always takes priority, subject to physical machine capacity and the provider's
actual limit. The latest timing instruction wins over earlier messages.

The factory shows held starts with the condition or scheduled time in full-size words and **Start now**. Queued
requests show their condition and the same action before opening their detail. There is no options page, meter
panel, money editor, priority star, mode ladder, preview delay or long-press gesture. Existing non-paused modes and
repo priorities normalize to the recommended rhythm when the server starts. Existing paid-spend caps are preserved;
the default remains zero. Lower-level mode APIs remain for compatibility.

Internally, provider meters, capacity, pacing and spend protection remain in `server/tempo.ts` and
`server/tempo-service.ts`. A model-specific quota cannot apply provider-wide backoff unless a shared meter is full.
Fable's meter only constrains Fable; other Claude models and Codex retain their own admission checks.

The session route saves a deferred start before replying with HTTP 429 (CLI exit 75). It stores the validated
brief and author in a private outbox. With `--ask rN`, the ledger and the factory show the same receipt. An
explicit “now” releases it, and a cancellation or a dispatch elsewhere prevents a second start. The next intake
skips requests with saved starts. The server links the session to its request on dispatch.

Deferred starts are durable outbox entries. A scheduled step carries its admission entitlement through retry and
restart, so competing automatic work cannot indefinitely push the promised step forward. Other real constraints
can still hold it; its text then names the condition. Start now prioritizes that same entry, preserving its identity
and at-most-once delivery. Only the authenticated person's browser may invoke it. Failed/uncertain deliveries are
never silently replayed by this control.

Intake filters cooldowns before planning: a suppressed wake-up consumes no start token. Explicit now bypasses that
cooldown and can wake weevboss even while automatic work is paused.

Coverage: tempo arithmetic, service/intake, start door, outbox restart/deadline/idempotency, ledger timing,
wake-ups, factory and request controls, and the long-run pacing simulation. Browser review uses phone and desktop
viewports; a physical phone remains a separate check.
