# Tempo

The factory and classic Settings share one control. **Off** removes pacing, repo limits, reserves and automatic
pauses. It rechecks saved briefs immediately. Machine capacity and real provider limits still apply. **Automatic**
paces starts. **Paused** waits for a manual start. The server keeps the saved choice, repo priorities and monthly
spending cap across restarts. The default spending cap remains zero.

Automatic checks each meter separately. It estimates the time to use the balance from the average rate since
the window opened. If that time exceeds the time until reset, the threshold rises to 100% within the last 36
hours of a weekly meter or the last hour of a five-hour meter. The final hour of a week and final five minutes
of a short window always release the reserve. Weekly pacing also ends when that reserve is released. The same
threshold applies to new starts and running work. A missing reset time leaves the usual threshold in place.

Held starts show their condition and **Start now**. The latest timing instruction wins over earlier messages.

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
