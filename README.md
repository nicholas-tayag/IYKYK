# IYKYK

IYKYK verifies that a pull-request author understands the code they are shipping. It generates a
short questionnaire from the diff, posts it on the PR, and keeps a status check open until the
author explains the change in their own words.

It runs entirely in GitHub Actions with GitHub Models. There is no server to deploy, Docker image
to run, database to maintain, or API key to buy.

## Quick start

Run one command from any cloned GitHub repository:

```bash
npx iykyk-pr
```

The setup wizard checks your GitHub access, creates an isolated `iykyk/setup` branch through the
GitHub API, and opens a ready-to-merge pull request. Your current branch and local changes are never
touched.

```text
IYKYK setup wizard

✓ Created workflow on iykyk/setup
✓ Opened setup PR: https://github.com/owner/repo/pull/12

Merge the PR and IYKYK will run automatically.
```

If you prefer to manage Git yourself, write the workflow locally instead:

```bash
npx iykyk-pr --local
```

Both `npx iykyk-pr` and `npx iykyk-pr setup-wizard` launch the same wizard. After the setup PR is
merged, IYKYK runs automatically whenever a pull request is opened or updated. You never need to
run the setup command again.

The installer is idempotent and never overwrites an existing customized workflow.

## What happens on a pull request

1. A contributor opens a PR or pushes a new commit.
2. IYKYK reads the bounded diff and generates 2–4 mechanism questions.
3. The `IYKYK questionnaire` check waits for an answer.
4. The contributor replies to the questionnaire on the PR.
5. IYKYK grades the explanation and passes the check when the answer demonstrates understanding.

A new push creates a questionnaire for the new head commit, so an answer about stale code cannot
unblock the current change.

## Make IYKYK required

After its first run, open:

`Settings → Rules → Rulesets → New branch ruleset → Require status checks`

Select `IYKYK questionnaire`. GitHub will then prevent merging until the author passes the check.

## Install without npm

Create `.github/workflows/iykyk.yml`:

```yaml
name: IYKYK Questionnaire

on:
  pull_request:
    types: [opened, reopened, synchronize, ready_for_review]
  issue_comment:
    types: [created]

permissions:
  contents: read
  models: read
  pull-requests: write
  issues: write
  checks: write

jobs:
  iykyk:
    uses: nicholas-tayag/IYKYK/.github/workflows/reusable-iykyk.yml@v1
```

The caller stays small while the implementation remains centralized in IYKYK. Improvements to the
shared workflow apply automatically to every opted-in repository.

## Configuration

The default model is `openai/gpt-4.1-mini`, with `openai/gpt-4o-mini` as its automatic fallback.
Transient rate-limit and service errors are retried with exponential backoff. Set an `IYKYK_MODEL`
GitHub repository variable to choose another primary model from the GitHub Models catalog.

Free GitHub Models usage is rate-limited. IYKYK does not opt into paid usage; if the included
allowance is exhausted, the workflow fails instead of creating a charge.

## Security

- IYKYK never executes pull-request code.
- Forked pull requests are skipped because their restricted tokens cannot update protected checks.
- Diff input is token-redacted and bounded to roughly 30,000 characters.
- Questionnaire state is stored in an IYKYK-owned hidden PR comment.
- Only comments of at least 80 characters are considered answers.

## Development

```bash
npm ci
npm test
```

The test suite validates action state, redaction, rendering, installation, and setup-wizard
behavior without GitHub Models credentials or external network calls.

`npm run eval` runs the labeled grading corpus against GitHub Models and reports accuracy,
false-pass rate, and false-fail rate. Set `IYKYK_EVAL_RUNS` to measure repeated-run consistency.
Maintainers can run the same corpus from the **IYKYK Model Evaluation** workflow and read the
metrics in its workflow summary.

See [Architecture](docs/ARCHITECTURE.md), [Contributing](CONTRIBUTING.md), and
[Security](SECURITY.md) for implementation and project policies.

## Publishing

IYKYK has one zero-dependency npm package: `iykyk-pr`. It contains the setup wizard, local
installer, and workflow template. The GitHub Action itself is released from this repository.

A published GitHub Release whose tag matches the package version (for example, `v1.1.0`) validates
the complete suite, publishes npm with provenance, and advances the stable `v1` action tag. npm
trusted publishing must be connected to `.github/workflows/release.yml` before the first automated
release; no long-lived npm token is stored in GitHub.
