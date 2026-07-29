import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const installerRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const template = await readFile(path.join(installerRoot, "templates", "iykyk.yml"), "utf8");
const tempRoot = await mkdtemp(path.join(os.tmpdir(), "iykyk-installer-"));
const consumerRoot = path.join(tempRoot, "consumer");

function run(command, args, cwd) {
  const { INIT_CWD: _ignored, ...cleanEnv } = process.env;
  const result = spawnSync(command, args, { cwd, encoding: "utf8", env: cleanEnv });
  assert.equal(result.status, 0, `${command} failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout + result.stderr;
}

run("npm", ["init", "--yes"], tempRoot);
const packOutput = run("npm", ["pack", "--json", installerRoot], tempRoot);
const [{ filename }] = JSON.parse(packOutput);

await mkdir(consumerRoot);
run("npm", ["init", "--yes"], consumerRoot);
const firstInstall = run("npm", ["install", "--save-dev", path.join(tempRoot, filename)], consumerRoot);
const workflowPath = path.join(consumerRoot, ".github", "workflows", "iykyk.yml");
const workflowExists = await access(workflowPath).then(() => true, () => false);
if (!firstInstall.includes("IYKYK: installed") && !workflowExists) {
  const explicitInstall = run("npx", ["iykyk-action"], consumerRoot);
  assert.match(explicitInstall, /IYKYK: installed \.github\/workflows\/iykyk\.yml/);
}
assert.equal(await readFile(workflowPath, "utf8"), template);

const secondInstall = run("node", [path.join(installerRoot, "bin", "install.mjs")], consumerRoot);
assert.match(secondInstall, /workflow is already installed/);

await writeFile(workflowPath, "# user's custom workflow\n");
const protectedInstall = run("node", [path.join(installerRoot, "bin", "install.mjs")], consumerRoot);
assert.match(protectedInstall, /left existing workflow unchanged/);
assert.equal(await readFile(workflowPath, "utf8"), "# user's custom workflow\n");

console.log("IYKYK installer passed fresh-install, idempotency, and non-overwrite tests.");
