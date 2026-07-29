# IYKYK architecture

## Product boundary

IYKYK is a comprehension signal, not an authority on correctness. It should never execute PR
code, silently override CI, or pretend that a name-based dependency graph is complete.

## Current system

```text
GitHub webhooks
      |
      v
Probot adapter -> gate orchestrator -> context builder -> @reckon/core -> OpenAI
      |                  |                 |
      +---------- GitHub checks/comments  +-- ephemeral repository snapshot
                         |
                         v
                   Supabase/Postgres
```

The current service is intentionally small: one Node/TypeScript process, a vendored core package,
an OpenAI adapter, and a Supabase store. The repository graph is created per PR and discarded after
the decision context is generated.

## Scale-out target

```text
GitHub -> webhook ingress -> durable queue -> gate workers -> GitHub API
                              |       |             |
                              |       +-> context workers
                              +-> retry/DLQ          +-> model gateway
                                                        |
                                                  provider adapters

Postgres: installations, PR state, idempotency, attempts, audit events
Object storage: short-lived bounded snapshots (optional, encrypted, TTL)
Metrics/traces: latency, retries, model cost, pass rate, false-positive reports
```

### Phase 1: make the MVP safe to operate

- Add a durable job table or queue and replace fire-and-forget handlers with retries.
- Make every handler idempotent on `(installation_id, repo_id, pr_number, head_sha, event_id)`.
- Add explicit timeouts, cancellation, exponential backoff, and a dead-letter path.
- Add contract tests for opened, synchronized, comment, uninstall, and duplicate webhook events.
- Keep model calls behind the existing `LlmBackend` boundary so providers can be swapped.

### Phase 2: isolate expensive work

- Split webhook ingress from gate workers; ingress should only authenticate, persist, and enqueue.
- Bound tarball size, file count, graph time, diff tokens, and model tokens before work starts.
- Add per-installation and global budgets backed by atomic database counters.
- Cache immutable artifacts by commit SHA with a short TTL; never persist source by default.
- Add a model gateway for routing, structured output validation, retries, and spend accounting.

### Phase 3: multi-tenant platform

- Partition tenant data by installation and enforce row-level authorization in every read path.
- Add tenant configuration for advisory/blocking mode, rigor, language allowlists, and budgets.
- Introduce an event/outbox ledger for auditability without coupling the merge path to analytics.
- Add an operations console for stuck jobs, DLQ replay, installation health, and cost controls.
- Version prompts, graph extractors, and grading policies; store versions with every decision.

## Reliability invariants

1. A duplicate webhook cannot create duplicate active gates.
2. A stale worker cannot mark a newer PR head as passed.
3. A grader outage never silently unblocks a PR.
4. A repository snapshot is bounded, ephemeral, and never executed.
5. Uninstall removes installation-scoped state; user-requested deletion removes durable personal data.
6. Every externally visible decision has a traceable policy, model, and input version.

## Recommended next implementation slice

Start with a local `jobs` abstraction and a Postgres-backed worker loop. Keep the existing handler
functions as application services, but have webhook callbacks enqueue typed jobs. This creates a
clean seam for Redis, Cloud Tasks, SQS, or another queue later without rewriting the gate logic.
Add an idempotency table at the same time; reliability is more valuable than adding another user
surface before the first production cohort.
