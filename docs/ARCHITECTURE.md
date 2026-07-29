# Architecture

IYKYK is a serverless GitHub Action. Consumer repositories install a small caller workflow; all
questionnaire logic runs on GitHub-hosted runners with the caller repository's temporary token.

```text
Pull request event
        │
        ▼
Reusable workflow ──► composite action
        │                    │
        │                    ├─ fetch and bound the authenticated PR diff
        │                    ├─ request schema-constrained questions from GitHub Models
        │                    ├─ post or update the questionnaire comment
        │                    └─ create an action-required Check Run
        │
PR comment event
        │
        ▼
Decode commit-bound state ──► grade explanation ──► update Check Run
```

## Components

- `action.yml` describes the Marketplace-facing composite action.
- `src/action/runner.mjs` orchestrates GitHub REST API and GitHub Models requests.
- `src/action/core.mjs` contains deterministic state, redaction, validation, and rendering logic.
- `.github/workflows/reusable-iykyk.yml` is the shared workflow called by consumer repositories.
- `packages/iykyk-pr` provides the recommended setup wizard.
- `packages/installer` contains the workflow template and low-level installer.
- `packages/create-iykyk` preserves the `npm create iykyk` entry point.

## State model

IYKYK does not require a database. It stores the generated questions, private rubric, PR number,
and head commit SHA in a base64url-encoded marker inside its own questionnaire comment. Comments
are upserted rather than duplicated. An answer is gradeable only when the stored SHA matches the
current PR head, preventing an explanation for stale code from passing a newer commit.

## Security boundaries

- The action uses the job-scoped `GITHUB_TOKEN`; no long-lived token is stored.
- Permissions are explicit: repository contents and models are read-only, while PR comments and
  check runs receive write access.
- Pull-request code is never checked out or executed.
- Diff input is token-redacted and bounded to approximately 30,000 characters.
- Forked pull requests are skipped because their restricted tokens cannot safely update checks.
- GitHub Models responses use strict JSON schemas and are validated again before use.

## Distribution

The public `v1` reusable workflow centralizes runtime updates. The setup wizard creates a dedicated
branch and setup PR through the GitHub API, avoiding mutations to the user's current worktree. The
local fallback is idempotent and never overwrites a customized workflow.
