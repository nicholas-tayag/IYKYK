import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const action = await readFile(new URL('action.yml', root), 'utf8');
const reusable = await readFile(new URL('.github/workflows/reusable-iykyk.yml', root), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('packages/iykyk-pr/package.json', root), 'utf8'));

assert.match(packageJson.version, /^\d+\.\d+\.\d+$/);
assert.equal(packageJson.name, 'iykyk-pr');
assert.equal(packageJson.bin.iykyk, 'bin/iykyk.mjs');
assert.equal(packageJson.bin['iykyk-pr'], 'bin/iykyk.mjs');
assert.equal(packageJson.publishConfig.access, 'public');
assert.equal(packageJson.publishConfig.provenance, true);

for (const field of ['name:', 'description:', 'branding:', 'runs:', 'using: composite']) {
  assert.ok(action.includes(field), `action.yml is missing Marketplace field: ${field}`);
}
assert.match(reusable, /nicholas-tayag\/IYKYK/);
assert.match(reusable, /ref: v1/);

const releaseTag = process.env.IYKYK_RELEASE_TAG;
if (releaseTag) assert.equal(releaseTag, `v${packageJson.version}`, 'release tag must match the npm package version');

console.log(`PASS: release metadata is valid for iykyk-pr@${packageJson.version}`);
