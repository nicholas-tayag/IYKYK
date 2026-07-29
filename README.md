# IYKYK

IYKYK adds a short comprehension questionnaire to every pull request. It runs entirely in
GitHub Actions: no server, database, Fly.io deployment, or local command is required.

## How it works

1. Open a pull request or push another commit to it.
2. IYKYK reads the diff and posts 2–4 mechanism questions.
3. The `IYKYK questionnaire` check remains incomplete.
4. Reply to the questionnaire in your own words.
5. IYKYK grades the explanation and turns the check green when it passes.

Every new push creates a questionnaire for the new head commit, so an answer for stale code cannot
unblock the current PR.

## Use it in this repository

Add an `OPENAI_API_KEY` Actions secret under:

`Settings → Secrets and variables → Actions → New repository secret`

That is the only required setup. The included workflow at
`.github/workflows/iykyk.yml` handles PR updates and answers automatically.

To make the check required before merging, open:

`Settings → Rules → Rulesets → New branch ruleset → Require status checks`

Select `IYKYK questionnaire` after its first run.

## Add it to another repository

Add the same `OPENAI_API_KEY` secret, then create `.github/workflows/iykyk.yml`:

```yaml
name: IYKYK Questionnaire

on:
  pull_request:
    types: [opened, reopened, synchronize, ready_for_review]
  issue_comment:
    types: [created]

permissions:
  contents: read
  pull-requests: write
  issues: write
  checks: write

jobs:
  questionnaire:
    if: >-
      github.event_name == 'pull_request' ||
      (github.event_name == 'issue_comment' && github.event.issue.pull_request)
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: nicholas-tayag/IYKYK@main
        with:
          github-token: ${{ github.token }}
          openai-api-key: ${{ secrets.OPENAI_API_KEY }}
```

The default model is `gpt-5.4-mini`. Override it with the action’s `model` input or an
`IYKYK_MODEL` repository variable.

## Security and limits

- IYKYK does not execute pull-request code.
- Forked pull requests are skipped so repository secrets are not exposed.
- Diff input is token-redacted and bounded to roughly 30,000 characters.
- Questionnaire state is stored in an IYKYK-owned hidden PR comment.
- Only comments of at least 80 characters are considered answers.

## Development

```bash
npm install
npm test
npm run build
```

The action’s core tests do not use GitHub, OpenAI, or network credentials.
