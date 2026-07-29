# IYKYK

IYKYK is a GitHub App that asks one question before a pull request merges:

> Does a human understand the mechanism they are shipping?

It complements normal CI and AI review. CI checks whether the code passes. IYKYK checks
whether a reviewer can explain the important change in their own words.

## MVP flow

1. A pull request opens or is updated.
2. IYKYK classifies the diff and skips trivial or peripheral-only changes.
3. For load-bearing changes, it builds a bounded, in-memory repository graph.
4. A model generates a small set of mechanism questions.
5. A reviewer replies in the PR thread.
6. An independent grading pass either opens the gate or names the single missing concept.

The webhook is acknowledged immediately. Long-running graph and model work runs asynchronously,
which keeps GitHub delivery reliable. The current implementation uses Supabase for durable gate
state and OpenAI for decomposition and grading.

## Local development

```bash
npm install
npm run build
npm test
```

`npm test` runs a bounded, credential-free PR self-test against IYKYK-shaped events for this
repository. It drives the real opened, comment, and synchronize handlers with an in-memory store,
a deterministic grader, and a fake Octokit backed by an allowlisted tarball of local IYKYK source
files. It does not need GitHub, Supabase, or OpenAI credentials and fails if code attempts a global
network request. This is the command to run on IYKYK pull requests before enabling the app in other
repositories.

The existing live integration round trip remains available as `npm run test:live`; it requires the
Supabase and OpenAI variables below and exercises those real services.

Required environment variables for a live run:

```text
APP_ID
PRIVATE_KEY
WEBHOOK_SECRET
SUPABASE_URL
SUPABASE_SECRET_KEY
OPENAI_API_KEY
```

Optional controls use the `IYKYK_` prefix: `IYKYK_GRADER_MODEL`, `IYKYK_DAILY_PER_INSTALL`,
and `IYKYK_DAILY_GLOBAL`.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the current system and scale-out plan.

The deliberate boundaries are:

- GitHub adapter: webhooks, checks, comments, and installation permissions.
- Gate orchestration: idempotent PR state transitions and policy decisions.
- Intelligence ports: repository context, decomposition, grading, and closeout.
- Persistence port: checkpoints and attempts, with Supabase as the first adapter.
- Background execution: durable jobs are the next scale step beyond the current fire-and-forget worker.

## Product direction

IYKYK should grow from a merge gate into a lightweight “understanding layer” for engineering:
review-time comprehension, reusable explanations, onboarding context, and signals about which
parts of a codebase are hardest to reason about. Keep the merge decision explainable, bounded,
and reversible as those surfaces expand.
