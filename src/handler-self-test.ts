/**
 * Credential-free handler self-test.
 *
 * Drives IYKYK's real exported PR handlers with GitHub-shaped events for this repository while
 * replacing every external boundary: Octokit, Supabase, and the LLM backend. The fake repository
 * tarball is assembled from a small allowlist of IYKYK source files so the structural-context path
 * is exercised without a checkout, network request, GitHub token, database, or model credential.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { pack } from 'tar-stream';
import type { Decision, LlmBackend } from '@reckon/core';
import { onIssueComment, onPullRequestOpened, onPullRequestSynchronize, type Deps } from './handlers.js';
import { RECKON_CHECK } from './format.js';
import type {
  CheckpointRow,
  NewAttempt,
  NewCheckpoint,
  NewDemonstration,
  SupabaseStore,
} from './store/supabase.js';
import {
  SELF_TEST_CHANGED_FILES,
  SELF_TEST_DECISIONS,
  SELF_TEST_DIFF,
  SELF_TEST_INSTALLATION_ID,
  SELF_TEST_PR_NUMBER,
  SELF_TEST_REPOSITORY_ID,
  SELF_TEST_SOURCE_ALLOWLIST,
  commentPayload,
  openedPayload,
  synchronizePayload,
} from './test-fixtures/iykyk-pr-events.js';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const MAX_SELF_TEST_FILE_BYTES = 256 * 1024;
const MAX_SELF_TEST_TOTAL_BYTES = 1024 * 1024;

class MemoryStore {
  installations = new Map<number, { id: number; account_login: string; account_type: string }>();
  repos = new Map<number, { id: number; installation_id: number; full_name: string }>();
  checkpoints: CheckpointRow[] = [];
  attempts: NewAttempt[] = [];
  users = new Map<number, { github_id: number; github_login?: string; email?: string }>();
  demonstrations: NewDemonstration[] = [];
  private nextCheckpoint = 1;

  async upsertInstallation(value: { id: number; account_login: string; account_type: string }): Promise<void> {
    this.installations.set(value.id, value);
  }

  async upsertRepo(value: { id: number; installation_id: number; full_name: string }): Promise<void> {
    this.repos.set(value.id, value);
  }

  async createCheckpoint(value: NewCheckpoint): Promise<CheckpointRow> {
    const now = new Date(Date.UTC(2026, 0, 1, 0, 0, this.nextCheckpoint)).toISOString();
    const row: CheckpointRow = {
      id: `self-checkpoint-${this.nextCheckpoint++}`,
      ...value,
      check_run_id: value.check_run_id ?? null,
      status: 'pending',
      passed_by: null,
      passed_by_id: null,
      passed_at: null,
      closeout: null,
      created_at: now,
      updated_at: now,
    };
    this.checkpoints.push(row);
    return row;
  }

  async findPendingCheckpoint(repoId: number, prNumber: number): Promise<CheckpointRow | null> {
    return [...this.checkpoints].reverse().find(
      (row) => row.repo_id === repoId && row.pr_number === prNumber && row.status === 'pending',
    ) ?? null;
  }

  async findLatestCheckpoint(repoId: number, prNumber: number): Promise<CheckpointRow | null> {
    return [...this.checkpoints].reverse().find(
      (row) => row.repo_id === repoId && row.pr_number === prNumber,
    ) ?? null;
  }

  async getCheckpoint(id: string): Promise<CheckpointRow | null> {
    return this.checkpoints.find((row) => row.id === id) ?? null;
  }

  async recordAttempt(value: NewAttempt): Promise<void> {
    this.attempts.push(value);
  }

  async listAttemptExplanations(checkpointId: string): Promise<string[]> {
    return this.attempts
      .filter((attempt) => attempt.checkpoint_id === checkpointId)
      .map((attempt) => attempt.explanation);
  }

  async markCheckpointPassed(
    id: string,
    by: { passed_by: string; passed_by_id: number; closeout?: unknown },
  ): Promise<void> {
    const row = await this.getCheckpoint(id);
    assert.ok(row, `checkpoint ${id} must exist`);
    row.status = 'passed';
    row.passed_by = by.passed_by;
    row.passed_by_id = by.passed_by_id;
    row.passed_at = new Date(Date.UTC(2026, 0, 1, 0, 1)).toISOString();
    row.closeout = by.closeout ?? null;
  }

  async updateCheckpointHead(id: string, headSha: string): Promise<void> {
    const row = await this.getCheckpoint(id);
    assert.ok(row, `checkpoint ${id} must exist`);
    row.head_sha = headSha;
  }

  async countInstallGatesSince(installationId: number): Promise<number> {
    const repoIds = new Set([...this.repos.values()]
      .filter((repo) => repo.installation_id === installationId)
      .map((repo) => repo.id));
    return this.checkpoints.filter((row) => repoIds.has(row.repo_id)).length;
  }

  async countGlobalGatesSince(): Promise<number> {
    return this.checkpoints.length;
  }

  async upsertUser(value: { github_id: number; github_login?: string; email?: string }): Promise<void> {
    this.users.set(value.github_id, value);
  }

  async recordDemonstrations(rows: NewDemonstration[]): Promise<void> {
    this.demonstrations.push(...rows);
  }
}

class DeterministicBackend implements LlmBackend {
  calls: Array<{ kind: 'decompose' | 'grade' | 'closeout'; system: string; user: string }> = [];

  async complete(system: string, user: string): Promise<string> {
    if (system.includes('GROUPED into coherent sub-problems')) {
      this.calls.push({ kind: 'decompose', system, user });
      return JSON.stringify({ decisions: SELF_TEST_DECISIONS });
    }
    if (user.startsWith('PLAN (ground truth;')) {
      this.calls.push({ kind: 'grade', system, user });
      return JSON.stringify({
        pass: true,
        hole: '',
        covered: SELF_TEST_DECISIONS.map((decision) => decision.concept),
        missing: [],
        note: 'deterministic local self-test grade',
      });
    }
    if (system.includes('writing the CLOSE after a reviewer')) {
      this.calls.push({ kind: 'closeout', system, user });
      return JSON.stringify({
        topics: SELF_TEST_DECISIONS.map((decision) => ({
          concept: decision.concept,
          verdict: 'strong',
          note: `Explained ${decision.concept} using its failure mode.`,
        })),
        strongest: 'Connected duplicate delivery handling to the same-head checkpoint guard.',
        growth_edge: 'Keep the snapshot limits visible as the repository grows.',
        one_line: 'Your record now shows the IYKYK merge-gate mechanism.',
      });
    }
    throw new Error('self-test backend received an unexpected prompt');
  }
}

interface GithubCalls {
  tarballs: Array<{ owner: string; repo: string; ref: string }>;
  checksCreated: any[];
  checksUpdated: any[];
  comments: any[];
}

async function createBoundedRepositoryTarball(): Promise<{ data: Buffer; sourceBytes: number }> {
  const archive = pack();
  const chunks: Buffer[] = [];
  const output = (async () => {
    for await (const chunk of archive) chunks.push(Buffer.from(chunk));
  })();
  let sourceBytes = 0;

  for (const path of SELF_TEST_SOURCE_ALLOWLIST) {
    const content = await readFile(new URL(`../${path}`, import.meta.url));
    assert.ok(content.byteLength <= MAX_SELF_TEST_FILE_BYTES, `${path} exceeds the self-test file bound`);
    sourceBytes += content.byteLength;
    assert.ok(sourceBytes <= MAX_SELF_TEST_TOTAL_BYTES, 'self-test source allowlist exceeds its byte bound');
    archive.entry({ name: `nicky-IYKYK-self-test/${path}` }, content);
  }
  archive.finalize();
  await output;
  return { data: gzipSync(Buffer.concat(chunks)), sourceBytes };
}

function fakeOctokit(tarball: Buffer): { octokit: any; calls: GithubCalls } {
  let nextCheckId = 7_001;
  const calls: GithubCalls = { tarballs: [], checksCreated: [], checksUpdated: [], comments: [] };
  const octokit = {
    pulls: {
      listFiles: Symbol('listFiles'),
      get: async () => ({ data: SELF_TEST_DIFF }),
    },
    paginate: async () => SELF_TEST_CHANGED_FILES.map((filename) => ({ filename })),
    request: async (route: string, params: any) => {
      assert.equal(route, 'GET /repos/{owner}/{repo}/tarball/{ref}');
      calls.tarballs.push({ owner: params.owner, repo: params.repo, ref: params.ref });
      return { data: tarball };
    },
    checks: {
      create: async (params: any) => {
        calls.checksCreated.push(params);
        return { data: { id: nextCheckId++ } };
      },
      update: async (params: any) => {
        calls.checksUpdated.push(params);
        return { data: {} };
      },
    },
    issues: {
      createComment: async (params: any) => {
        calls.comments.push(params);
        return { data: { id: 8_001 + calls.comments.length } };
      },
    },
  };
  return { octokit, calls };
}

function context(octokit: any, payload: any): any {
  return {
    octokit,
    payload,
    log: { info: () => {}, warn: () => {} },
  };
}

function report(label: string, assertion: () => void): void {
  assertion();
  console.log(`  ✓ ${label}`);
}

async function main(): Promise<void> {
  const originalFetch = globalThis.fetch;
  let globalNetworkAttempts = 0;
  globalThis.fetch = (async () => {
    globalNetworkAttempts++;
    throw new Error('network access is forbidden in the IYKYK self-test');
  }) as typeof fetch;

  try {
    console.log('IYKYK local PR self-test');
    const tarball = await createBoundedRepositoryTarball();
    const store = new MemoryStore();
    const backend = new DeterministicBackend();
    const github = fakeOctokit(tarball.data);
    const deps: Deps = {
      store: store as unknown as SupabaseStore,
      backend,
      rigor: 'medium',
      dailyPerInstall: 100,
      dailyGlobal: 1_000,
    };

    await onPullRequestOpened(context(github.octokit, openedPayload()), deps);
    const checkpoint = await store.findPendingCheckpoint(SELF_TEST_REPOSITORY_ID, SELF_TEST_PR_NUMBER);
    report('opened event creates one pending IYKYK check and checkpoint', () => {
      assert.ok(checkpoint);
      assert.equal(store.checkpoints.length, 1);
      assert.equal(github.calls.checksCreated.length, 1);
      assert.equal(github.calls.checksCreated[0].name, RECKON_CHECK);
      assert.equal(github.calls.checksCreated[0].status, 'in_progress');
    });
    report('own-repository snapshot is allowlisted, bounded, and included in decomposition', () => {
      assert.ok(tarball.sourceBytes > 0 && tarball.sourceBytes <= MAX_SELF_TEST_TOTAL_BYTES);
      assert.deepEqual(github.calls.tarballs, [{
        owner: 'nicky', repo: 'IYKYK', ref: 'iykyk-self-test-opened',
      }]);
      const decomposition = backend.calls.find((call) => call.kind === 'decompose');
      assert.match(decomposition?.user ?? '', /\[Structural context for this change/);
      assert.match(decomposition?.user ?? '', /src\/handlers\.ts/);
    });
    report('opened event posts the IYKYK explanation prompt', () => {
      assert.equal(github.calls.comments.length, 1);
      assert.match(github.calls.comments[0].body, /IYKYK: explain to merge/);
    });

    const countsBeforeRedelivery = {
      backend: backend.calls.length,
      checks: github.calls.checksCreated.length,
      comments: github.calls.comments.length,
      tarballs: github.calls.tarballs.length,
    };
    await onPullRequestOpened(context(github.octokit, openedPayload()), deps);
    report('same-head opened redelivery is idempotent before external work', () => {
      assert.equal(store.checkpoints.length, 1);
      assert.deepEqual({
        backend: backend.calls.length,
        checks: github.calls.checksCreated.length,
        comments: github.calls.comments.length,
        tarballs: github.calls.tarballs.length,
      }, countsBeforeRedelivery);
    });

    await onIssueComment(context(github.octokit, commentPayload()), deps);
    report('owner explanation passes, updates the check, and records the attempt', () => {
      assert.equal(checkpoint?.status, 'passed');
      assert.equal(checkpoint?.passed_by, 'nicky');
      assert.equal(store.attempts.length, 1);
      assert.ok(github.calls.checksUpdated.some((call) => call.conclusion === 'success'));
      assert.match(github.calls.comments.at(-1)?.body ?? '', /Merge unblocked/);
    });
    report('passing explanation writes the in-memory personal record', () => {
      assert.equal(store.users.get(9_100_004)?.github_login, 'nicky');
      assert.equal(store.demonstrations.length, SELF_TEST_DECISIONS.length);
    });

    const commentsBeforePush = github.calls.comments.length;
    await onPullRequestSynchronize(context(github.octokit, synchronizePayload()), deps);
    report('synchronize event re-evaluates the push and carries an unchanged pass forward', () => {
      assert.equal(store.checkpoints.length, 1);
      assert.equal(checkpoint?.head_sha, 'iykyk-self-test-push');
      assert.equal(github.calls.comments.length, commentsBeforePush);
      assert.ok(github.calls.checksCreated.some((call) =>
        call.head_sha === 'iykyk-self-test-push' && call.conclusion === 'success'));
      assert.equal(backend.calls.filter((call) => call.kind === 'decompose').length, 2);
    });
    report('self-test never attempts global network access and uses injected boundaries', () => {
      assert.equal(globalNetworkAttempts, 0);
      assert.equal(store.installations.has(SELF_TEST_INSTALLATION_ID), true);
    });

    const callKinds = backend.calls.map((call) => call.kind);
    assert.deepEqual(callKinds, ['decompose', 'grade', 'closeout', 'decompose']);
    assert.deepEqual(
      (store.checkpoints[0].decisions as Decision[]).map((decision) => decision.concept),
      SELF_TEST_DECISIONS.map((decision) => decision.concept),
    );
    console.log(`\nPASS: ${store.checkpoints.length} checkpoint, ${github.calls.checksCreated.length} checks, ${github.calls.tarballs.length} bounded snapshots, 0 network calls`);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

main().catch((error) => {
  console.error('IYKYK self-test failed:', error);
  process.exitCode = 1;
});
