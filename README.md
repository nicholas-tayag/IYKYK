# IYKYK

IYKYK adds a short comprehension questionnaire to every pull request. It runs entirely in
GitHub Actions using the free, rate-limited GitHub Models allowance. There is no server,
database, deployment, API key, or local command to configure.

## How it works

1. Open a pull request or push another commit to it.
2. IYKYK reads the diff and posts 2–4 mechanism questions.
3. The `IYKYK questionnaire` check remains incomplete.
4. Reply to the questionnaire in your own words.
5. IYKYK grades the explanation and turns the check green when it passes.

Every new push creates a questionnaire for the new head commit, so an answer for stale code cannot
unblock the current PR.

## Use it in this repository

Nothing else is required. The included `.github/workflows/iykyk.yml` workflow uses GitHub’s
automatic `GITHUB_TOKEN` for repository access and GitHub Models inference.

To make the check required before merging, open:

`Settings → Rules → Rulesets → New branch ruleset → Require status checks`

Select `IYKYK questionnaire` after its first run.

## Add it to another repository

From that repository, run the zero-dependency setup package:

```bash
npx iykyk-action
```

The command creates `.github/workflows/iykyk.yml`. Commit that file and IYKYK starts running
automatically on every new or updated pull request. There is no recurring local command and no
application server to deploy. Reinstalling is safe, and an existing customized workflow is never
overwritten.

You can also keep the installer as a dev dependency with `npm install --save-dev iykyk-action`.
It auto-configures the workflow when npm lifecycle scripts are enabled; newer npm security settings
may require one explicit `npx iykyk-action` after installation.

If the project does not use npm, create `.github/workflows/iykyk.yml` manually:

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
    uses: nicholas-tayag/IYKYK/.github/workflows/reusable-iykyk.yml@main
```

Add that caller workflow only to the projects where you want IYKYK enabled. All questionnaire
logic stays centralized here, so updates apply to every opted-in repository automatically.

The default model is `openai/gpt-4.1-mini` from the GitHub Models catalog. Override it with the
action’s `model` input or an `IYKYK_MODEL` repository variable.

Free GitHub Models usage is rate-limited. IYKYK does not opt into paid usage; if the account’s
included allowance is exhausted, the workflow fails instead of creating a charge.

## Security and limits

- IYKYK does not execute pull-request code.
- Forked pull requests are skipped because their workflow tokens cannot update protected checks.
- Diff input is token-redacted and bounded to roughly 30,000 characters.
- Questionnaire state is stored in an IYKYK-owned hidden PR comment.
- Only comments of at least 80 characters are considered answers.

## Development

```bash
npm install
npm test
npm run build
```

The action’s core tests do not use GitHub Models or network credentials.
