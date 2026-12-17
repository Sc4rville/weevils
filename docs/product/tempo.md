# Tempo

The factory and classic Settings share one control. **Off** removes pacing, repo limits, reserves and automatic
pauses. It rechecks saved briefs immediately. Machine capacity and real provider limits still apply. **Automatic**
paces starts. **Paused** waits for a manual start. The server keeps the saved choice, repo priorities and monthly
spending cap across restarts. The default spending cap remains zero.

Automatic budgets each account and window independently. The available pace in percentage points per hour
is the remaining percentage divided by the exact hours until reset. Expected demand is the larger of the
account's average hourly use over seven days and the work still booked, plus the new brief. Reservations
count only up to the reset. A meter with no known reset can only block at a confirmed provider limit.
An expired reading stops blocking immediately even if the provider's cache still shows 100%.
Forecasts never interrupt running work.

**Start now**, a direct correction and an explicit “now” skip forecasts and automatic pacing. Explicit
deferrals still apply. Priority determines the order of queued briefs. Only autonomous helpers wait for
burst tokens. Use `weevils send <id> "…" --interrupt` for a correction to a running session.

Internally, provider meters, capacity, pacing and spend protection remain in `server/tempo.ts` and
`server/tempo-service.ts`. A model-specific quota cannot apply provider-wide backoff unless a shared meter is full.
Fable's meter only constrains Fable; other Claude models and Codex retain their own admission checks.

The session route saves a deferred start before replying with HTTP 429 (CLI exit 75). It stores the validated
brief and author in a private outbox. With `--ask rN`, the ledger and the factory show the same receipt. An
explicit “now” releases it, and a cancellation or a dispatch elsewhere prevents a second start. The next intake
skips requests with saved starts. The server links the session to its request on dispatch.

The outbox rechecks quota holds every 20 seconds and capacity every five seconds. It keeps the
brief visible until delivery, even during a retry. After a restart it checks pending starts immediately.
Start now prioritizes that same entry, including a tap arriving during a retry. Only the authenticated
person's browser may invoke it. Failed or uncertain deliveries are never silently replayed.

Intake filters cooldowns before planning. Explicit now bypasses that
cooldown and can wake weevboss even while automatic work is paused.

Coverage: tempo arithmetic, service/intake, start door, outbox restart/deadline/idempotency, ledger timing,
wake-ups, factory and request controls, and the long-run pacing simulation. Browser review uses phone and desktop
viewports; a physical phone remains a separate check.
