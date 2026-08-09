# iykyk-pr

Set up automatic pull-request comprehension checks with one command:

```bash
npx iykyk-pr
```

The setup wizard detects the current GitHub repository, creates an isolated `iykyk/setup` branch,
commits the workflow through the GitHub API, and opens a ready-to-merge setup PR. It never commits
unrelated local changes.

```text
IYKYK setup wizard

✓ Created workflow on iykyk/setup
✓ Opened setup PR: https://github.com/owner/repo/pull/12

Merge the PR and IYKYK will run automatically.
```

Use `npx iykyk-pr --local` to create the workflow locally without GitHub CLI automation. The
installer is idempotent and leaves customized workflows unchanged.

If GitHub CLI is missing, signed out, or cannot access the current repository, the wizard falls
back to local setup automatically and prints the exact file to commit.
