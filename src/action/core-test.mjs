import assert from 'node:assert/strict';
import {
  boundedDiff, decodeState, parseModelJson, renderQuestionnaire, stateId,
  validateGrade, validateQuestionnaire,
} from './core.mjs';

const q = validateQuestionnaire({ questions: ['Why retry?', 'What can fail?'], rubric: ['Backoff', 'Idempotency'] });
assert.equal(q.questions.length, 2);
const state = { version: 1, id: stateId('nicky/IYKYK', 1, 'abc'), prNumber: 1, headSha: 'abcdef1234567890', ...q };
assert.deepEqual(decodeState(renderQuestionnaire(state)), state);
assert.equal(validateGrade(parseModelJson('```json\n{"pass":true,"feedback":"Good mechanism."}\n```')).pass, true);
assert.match(boundedDiff(`token=${'a'.repeat(64)}`), /REDACTED_TOKEN/);
assert.ok(boundedDiff('x'.repeat(40_000)).length <= 30_100);
assert.throws(() => validateQuestionnaire({ questions: ['one'], rubric: ['one'] }));
console.log('PASS: IYKYK action state, validation, redaction, and rendering');
