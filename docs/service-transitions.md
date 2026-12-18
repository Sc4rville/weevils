# Service transition admission

This is an isolated source candidate, not an installed transition capability. Importing the module does not add a
control route or authorize a restart. The previously tested backend revision does not contain this safeguard.

`server/service-transition.ts` is an admission primitive for a future supported host integration:

- Install the HTTP wrapper before application, connector, agent and proxy dispatch, including keyed and unkeyed
  requests. While held it returns an explicit unaccepted/retryable response before dispatch; it does not pretend a
  rejected request was durably delivered or create another outbox. Callers retain their original draft/key/source.
- Upgraded connections have a separate wrapper. They cannot bypass the fence; an existing connection remains an
  owned lease until it closes naturally. No socket or worker is closed to manufacture quiescence.
- Every autonomous work producer must provide a synchronous hold and an authoritative idle/revision snapshot.
  Missing declared coverage fails closed. HTTP response completion alone does not certify a background operation
  or outbox; those owners remain explicit participants. The gate never selects providers or owns their retries.
- The controller must be independently attributed outside the service's process scope. The Linux reader uses
  process start identity and cgroup membership, re-read through the dependency at each control step. Unknown scope,
  PID reuse, changed controller or a child scope of the service is not continuity proof.
- Readiness is a short-lived, durable permit bound to source, controller and participant revisions. Commit checks
  again after the last persistence step with no setup await before its control callback. A changed fact prevents
  the callback. Expiry never silently opens admission.
- Commit is persisted before control is attempted. An ambiguous/failed action remains committed on reload and
  cannot automatically repeat. Only explicit target/continuity verification can complete it. A precommit abort
  requires the same controller. Persistence failure stays closed; corrupt bytes remain intact.

These are component contracts, not proof that all production ingress, scheduler, provider, websocket and native
transport roots have been wired to them. A complete authenticated local control adapter, producer coverage and
safe service-manager orchestration still need review and exact-version validation before any installation uses
the primitive. There is no unauthenticated maintenance endpoint or implicit process signal in this candidate.
No live proxy/unit/config change, process injection or old-runtime retrofit follows from these tests. A running
version without the capability must report it as unavailable rather than infer safety from a zero queue snapshot.

## Native pending input

Fresh native queue evidence outranks transcript/screen projections, including a confirmed empty native queue.
Unavailable or expired native information remains unknown and retains the existing fallback display; it is not
an idle certificate. Main-lane counts obey the same rule.

`CodexBridge.pendingEvidence` uses the ordinary configured bridge and only `thread/read` and paginated
`thread/queue/list`. It never calls refresh/drain/start/delete/resume. It returns exact queued/client identities and
input hashes without exposing message text or rewriting origins. A changed or mismatched native thread/status is
unknown. The result is a time-bound observation, not an atomic lock on an external provider or proof that a queue
receipt is a running/completed turn. Production readiness still needs admission protection and launch/turn binding.

## Validation boundary

Fixtures use temporary private state, loopback HTTP/upgrade traffic and simulated participant/controller identities.
An external test controller also survives replacement of a throwaway HTTP child while the durable transition stays
closed until explicit target verification. This is not a systemd or production-server restart experiment.
They cover rejected keyed/unkeyed arrivals, exact retry identity, in-flight work after client disconnect, natural
upgrade closure, revision/owner/source changes, write failure, corruption, restart ambiguity and stale queue counts.
They neither run a provider nor experiment on a live installation. Existing uncertain receipts are never read into
the fixture or replayed. Full application wiring and real service transition proof are not implied.
