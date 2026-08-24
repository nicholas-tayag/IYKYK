import assert from "node:assert/strict";
import { constants } from "node:fs";
import { access, chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { githubPreflight, installLocally, parseArgs, runWizard } from "../src/wizard.mjs";

const packageRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tempRoot = await mkdtemp(path.join(os.tmpdir(), "iykyk-wizard-"));
const localRepo = path.join(tempRoot, "local");
await mkdir(localRepo);

assert.deepEqual(parseArgs(["setup-wizard", "--yes"]), {
  branch: null,
  help: false,
  local: false,
  printWorkflow: false,
  yes: true,
});
assert.deepEqual(parseArgs(["--local"]), {
  branch: null,
  help: false,
  local: true,
  printWorkflow: false,
  yes: false,
});
assert.deepEqual(parseArgs(["--branch", "iykyk/demo"]), {
  branch: "iykyk/demo",
  help: false,
  local: false,
  printWorkflow: false,
  yes: false,
});
assert.deepEqual(parseArgs(["--print-workflow"]), {
  branch: null,
  help: false,
  local: false,
  printWorkflow: true,
  yes: false,
});
assert.throws(() => parseArgs(["--wat"]), /Unknown option: --wat/);
assert.throws(() => parseArgs(["bootstrap"]), /Unknown command: bootstrap/);
assert.throws(() => parseArgs(["--branch"]), /--branch requires a branch name/);
assert.throws(() => parseArgs(["--branch", "iykyk/demo branch"]), /cannot contain whitespace/);
assert.throws(() => parseArgs(["--branch", "iykyk/one", "--branch", "iykyk/two"]), /--branch can only be provided once/);
assert.throws(() => parseArgs(["--local", "--branch", "iykyk/demo"]), /--branch can only be used when opening a setup PR/);
assert.throws(() => parseArgs(["--print-workflow", "--branch", "iykyk/demo"]), /--branch can only be used when opening a setup PR/);
assert.throws(() => parseArgs(["--local", "--print-workflow"]), /cannot be used together/);

const localResult = await installLocally(localRepo);
assert.equal(localResult.status, "created");
assert.match(await readFile(localResult.workflowPath, "utf8"), /reusable-iykyk\.yml@v1/);
assert.equal((await installLocally(localRepo)).status, "current");
await writeFile(localResult.workflowPath, "# custom\n");
assert.equal((await installLocally(localRepo)).status, "custom");
const emptyTemplateRepo = path.join(tempRoot, "empty-template");
await mkdir(emptyTemplateRepo);
assert.equal((await installLocally(emptyTemplateRepo, "")).status, "created");
assert.equal(await readFile(path.join(emptyTemplateRepo, ".github", "workflows", "iykyk.yml"), "utf8"), "");

const fakeBin = path.join(tempRoot, "bin");
const fakeRepo = path.join(tempRoot, "remote");
const logPath = path.join(tempRoot, "gh.log");
await mkdir(fakeBin);
await mkdir(fakeRepo);
const fakeGh = `#!/bin/sh\nprintf '%s\\n' "$*" >> "$IYKYK_TEST_GH_LOG"\ncase "$*" in\n  "auth status") exit 0 ;;\n  "repo view --json nameWithOwner,defaultBranchRef") printf '%s' '{"nameWithOwner":"owner/demo","defaultBranchRef":{"name":"main"}}' ;;\n  "api repos/owner/demo/contents/.github/workflows/iykyk.yml?ref=main") exit 1 ;;\n  "api repos/owner/demo/git/ref/heads/main") printf '%s' '{"object":{"sha":"abc123"}}' ;;\n  "api repos/owner/demo/git/ref/heads/iykyk/setup") exit 1 ;;\n  "pr create"*) printf '%s\\n' 'https://github.com/owner/demo/pull/7' ;;\n  *) printf '%s' '{}' ;;\nesac\n`;
const fakeGhPath = path.join(fakeBin, "gh");
await writeFile(fakeGhPath, fakeGh);
await chmod(fakeGhPath, 0o755);

const originalPath = process.env.PATH;
process.env.PATH = `${fakeBin}:${originalPath}`;
assert.deepEqual(githubPreflight(fakeRepo), { ok: true });
process.env.PATH = originalPath;

const result = spawnSync("node", [path.join(packageRoot, "bin", "iykyk.mjs"), "--yes"], {
  cwd: fakeRepo,
  encoding: "utf8",
  env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}`, IYKYK_TEST_GH_LOG: logPath },
});
assert.equal(result.status, 0, result.stderr);
assert.match(result.stdout, /Opened setup PR: https:\/\/github\.com\/owner\/demo\/pull\/7/);
const calls = await readFile(logPath, "utf8");
assert.match(calls, /git\/refs -f ref=refs\/heads\/iykyk\/setup -f sha=abc123/);
assert.match(calls, /contents\/.github\/workflows\/iykyk.yml/);
assert.match(calls, /pr create --repo owner\/demo --base main --head iykyk\/setup/);

const customBranchLogPath = path.join(tempRoot, "gh-custom-branch.log");
const customBranchRepo = path.join(tempRoot, "custom-branch");
await mkdir(customBranchRepo);
const customBranch = spawnSync(
  "node",
  [path.join(packageRoot, "bin", "iykyk.mjs"), "--yes", "--branch", "iykyk/manual-setup"],
  {
    cwd: customBranchRepo,
    encoding: "utf8",
    env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}`, IYKYK_TEST_GH_LOG: customBranchLogPath },
  },
);
assert.equal(customBranch.status, 0, customBranch.stderr);
const customBranchCalls = await readFile(customBranchLogPath, "utf8");
assert.match(customBranchCalls, /git\/ref\/heads\/iykyk\/manual-setup/);
assert.match(customBranchCalls, /git\/refs -f ref=refs\/heads\/iykyk\/manual-setup(?:-\d+)? -f sha=abc123/);
assert.match(customBranchCalls, /pr create --repo owner\/demo --base main --head iykyk\/manual-setup(?:-\d+)?/);

const printed = spawnSync("node", [path.join(packageRoot, "bin", "iykyk.mjs"), "--print-workflow"], {
  cwd: fakeRepo,
  encoding: "utf8",
});
assert.equal(printed.status, 0, printed.stderr);
assert.match(printed.stdout, /name: IYKYK Questionnaire/);
assert.match(printed.stdout, /uses: nicholas-tayag\/IYKYK\/\.github\/workflows\/reusable-iykyk\.yml@v1/);

const cancelledRepo = path.join(tempRoot, "cancelled");
await mkdir(cancelledRepo);
const originalLog = console.log;
const cancelledLogs = [];
console.log = (message = "") => cancelledLogs.push(String(message));
const cancelledResult = await runWizard([], cancelledRepo, {
  confirmSetupPr: async () => false,
});
console.log = originalLog;
assert.equal(cancelledResult.status, "cancelled");
assert.match(cancelledLogs.join("\n"), /No changes made\./);
try {
  await access(path.join(cancelledRepo, ".github", "workflows", "iykyk.yml"), constants.F_OK);
  assert.fail("Expected cancelled wizard run to avoid writing a local workflow.");
} catch (error) {
  assert.equal(error.code, "ENOENT");
}

console.log("IYKYK setup wizard passed local safety and GitHub PR automation tests.");
