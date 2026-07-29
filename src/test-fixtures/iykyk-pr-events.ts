import type { Decision } from '@reckon/core';

export const SELF_TEST_INSTALLATION_ID = 9_100_001;
export const SELF_TEST_REPOSITORY_ID = 9_100_002;
export const SELF_TEST_PR_NUMBER = 42;

export const SELF_TEST_DECISIONS: Decision[] = [
  {
    concept: 'webhook-idempotency',
    summary: 'A repeated pull_request delivery must not create a second gate for the same head SHA.',
    question: 'How does the handler prevent duplicate gates for one PR head?',
  },
  {
    concept: 'bounded-repository-context',
    summary: 'Repository context is built from a bounded, ephemeral source snapshot and may safely fall back.',
    question: 'Why can repository context fail without wedging the merge gate?',
  },
];

// This is intentionally shaped like an IYKYK handler change, not a toy repository. It is large
// enough to take the substantive gate path and mentions the same contracts the self-test asserts.
export const SELF_TEST_DIFF = `diff --git a/src/handlers.ts b/src/handlers.ts
index 1111111..2222222 100644
--- a/src/handlers.ts
+++ b/src/handlers.ts
@@ -70,6 +70,17 @@ async function openGate(context: any, deps: Deps): Promise<void> {
+  // Treat GitHub delivery as at-least-once and key the gate by repository, PR, and head SHA.
+  const prior = await deps.store.findLatestCheckpoint(repository.id, pr.number);
+  if (prior?.head_sha === pr.head.sha) return;
+
+  // Repository context is advisory and bounded. A failed snapshot must fall back to the diff.
+  const contextBudget = {
+    maxFiles: 1500,
+    maxBytes: 8 * 1024 * 1024,
+    timeoutMs: 8000,
+  };
+  context.log?.info?.({ contextBudget }, 'iykyk: bounded context enabled');
   const files = await gh.fetchFiles(octokit, owner, repo, pr.number);
   const diff = await gh.fetchDiff(octokit, owner, repo, pr.number);
   const cls = classify(files, diff);`;

export const SELF_TEST_CHANGED_FILES = ['src/handlers.ts', 'src/graph/context.ts'];

// Only these local files may enter the fake repository tarball. This keeps the self-test fast,
// deterministic, and representative of IYKYK's actual handler/context dependency neighborhood.
export const SELF_TEST_SOURCE_ALLOWLIST = [
  'src/handlers.ts',
  'src/github.ts',
  'src/format.ts',
  'src/graph/context.ts',
  'src/graph/repo-map.ts',
] as const;

const repository = {
  id: SELF_TEST_REPOSITORY_ID,
  name: 'IYKYK',
  full_name: 'nicky/IYKYK',
  default_branch: 'main',
  owner: { login: 'nicky', type: 'User' },
};

const installation = { id: SELF_TEST_INSTALLATION_ID };

export function openedPayload(): any {
  return {
    action: 'opened',
    installation: { ...installation },
    repository: structuredClone(repository),
    pull_request: {
      number: SELF_TEST_PR_NUMBER,
      node_id: 'PR_IYKYK_SELF_TEST',
      draft: false,
      head: { sha: 'iykyk-self-test-opened' },
    },
  };
}

export function commentPayload(): any {
  return {
    action: 'created',
    repository: structuredClone(repository),
    issue: { number: SELF_TEST_PR_NUMBER, pull_request: {} },
    comment: {
      id: 9_100_003,
      body: [
        'The latest checkpoint is looked up before any diff, model, check, or comment work,',
        'so a redelivery for the same head SHA exits without duplicating the gate. The source',
        'snapshot has file, byte, and time limits; if fetching or graphing fails, decomposition',
        'continues from the bounded diff instead of blocking the pull request.',
      ].join(' '),
      author_association: 'OWNER',
      user: { login: 'nicky', id: 9_100_004, type: 'User' },
    },
  };
}

export function synchronizePayload(): any {
  const payload = openedPayload();
  payload.action = 'synchronize';
  payload.pull_request.head.sha = 'iykyk-self-test-push';
  return payload;
}
