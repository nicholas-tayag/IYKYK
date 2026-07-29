# IYKYK

IYKYK verifies that a pull-request author understands the code they are shipping. It generates a
short questionnaire from the diff, posts it on the PR, and keeps a status check open until the
author explains the change in their own words.

It runs entirely in GitHub Actions with GitHub Models. There is no server to deploy, Docker image
to run, database to maintain, or API key to buy.

## Quick start

Run either command from the repository where you want IYKYK:

```bash
npm create iykyk
```

or:

```bash
npx iykyk-action
```

Then commit the generated workflow:

```bash
git add .github/workflows/iykyk.yml
git commit -m "Add IYKYK"
git push
```

That is the complete setup. From then on, IYKYK runs automatically whenever a pull request is
opened or updated. You never need to run either setup command again.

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
    uses: nicholas-tayag/IYKYK/.github/workflows/reusable-iykyk.yml@main
```

The caller stays small while the implementation remains centralized in IYKYK. Improvements to the
shared workflow apply automatically to every opted-in repository.

## Configuration

The default model is `openai/gpt-4.1-mini`. Set an `IYKYK_MODEL` GitHub repository variable to use
another model from the GitHub Models catalog.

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
npm install
npm test
npm run build
```

The test suite validates action state, redaction, rendering, installer behavior, graph analysis,
and the local PR lifecycle without GitHub Models credentials or external network calls.

## Publishing

IYKYK uses two small npm packages:

- `iykyk-action` contains the zero-dependency installer.
- `create-iykyk` provides the friendlier `npm create iykyk` alias.

Publish `iykyk-action` first, followed by `create-iykyk`.
