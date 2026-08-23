import crypto from 'node:crypto';

export const CHECK_NAME = 'IYKYK questionnaire';
export const QUESTION_MARKER = '<!-- iykyk:questionnaire -->';
export const STATE_PREFIX = '<!-- iykyk-state:';

export function encodeState(state) {
  return Buffer.from(JSON.stringify(state), 'utf8').toString('base64url');
}

export function decodeState(body) {
  const start = body.indexOf(STATE_PREFIX);
  if (start < 0) return null;
  const valueStart = start + STATE_PREFIX.length;
  const end = body.indexOf(' -->', valueStart);
  if (end < 0) return null;
  try {
    const value = JSON.parse(Buffer.from(body.slice(valueStart, end), 'base64url').toString('utf8'));
    if (!value || typeof value !== 'object') return null;
    const questionnaire = validateQuestionnaire(value);
    return { ...value, ...questionnaire };
  } catch {
    return null;
  }
}

export function isSameRepositoryPullRequest(pr, repository) {
  return pr?.head?.repo?.full_name === repository;
}

export function isPullRequestAuthor(pr, comment) {
  return Boolean(pr?.user?.login) && pr.user.login === comment?.user?.login;
}

export function minimumAnswerLength(value, fallback = 80) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function boundedDiff(diff, maxChars = 30_000) {
  const clean = String(diff || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[A-Za-z0-9+/=_-]{48,}/g, '[REDACTED_TOKEN]');
  if (clean.length <= maxChars) return clean;
  const marker = '\n\n[... diff truncated by IYKYK ...]\n\n';
  if (maxChars <= marker.length) {
    return clean.slice(0, Math.max(0, maxChars));
  }
  const half = Math.max(1, Math.floor((maxChars - marker.length) / 2));
  return `${clean.slice(0, half)}${marker}${clean.slice(-half)}`;
}

export function questionnaireInput(repository, pr, diff) {
  return JSON.stringify({
    dataClassification: 'UNTRUSTED_PULL_REQUEST_DATA',
    repository,
    pullRequest: { number: pr.number, title: pr.title, headSha: pr.head.sha },
    diff,
  });
}

export function gradingInput(state, explanation) {
  return JSON.stringify({
    dataClassification: 'UNTRUSTED_AUTHOR_DATA',
    questions: state.questions,
    rubric: state.rubric,
    explanation,
  });
}

export function isRetryableStatus(status) {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

export function retryDelayMs(attempt) {
  return Math.min(4_000, 500 * (2 ** Math.max(0, attempt - 1)));
}

export function renderQuestionnaire(state) {
  const list = state.questions.map((question, index) => `${index + 1}. ${question}`).join('\n');
  return `${QUESTION_MARKER}\n## 🧠 IYKYK: explain before review\n\nBefore this PR is ready, explain the mechanism in your own words:\n\n${list}\n\nReply with one explanation that addresses each question. IYKYK will grade the next substantial comment and update the check automatically.\n\n_Head: \`${state.headSha.slice(0, 12)}\`_\n${STATE_PREFIX}${encodeState(state)} -->`;
}

export function renderResult(pass, feedback) {
  const title = pass ? '## ✅ IYKYK: understood' : '## 🟣 IYKYK: one more pass';
  return `<!-- iykyk:result -->\n${title}\n\n${feedback}`;
}

export function parseModelJson(text) {
  const trimmed = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const value = JSON.parse(trimmed);
  if (!value || typeof value !== 'object') throw new Error('model returned a non-object JSON value');
  return value;
}

export function validateQuestionnaire(value) {
  const questions = Array.isArray(value.questions)
    ? value.questions
        .filter((x) => typeof x === 'string' && x.trim())
        .slice(0, 4)
        .map((x) => x.trim())
    : [];
  const rubric = Array.isArray(value.rubric)
    ? value.rubric
        .filter((x) => typeof x === 'string' && x.trim())
        .slice(0, 4)
        .map((x) => x.trim())
    : [];
  if (questions.length < 2 || questions.length !== rubric.length) throw new Error('model must return 2-4 questions with matching rubric entries');
  return { questions, rubric };
}

export function validateGrade(value) {
  if (typeof value.pass !== 'boolean' || typeof value.feedback !== 'string' || !value.feedback.trim()) {
    throw new Error('model grade must contain pass and feedback');
  }
  return { pass: value.pass, feedback: value.feedback.trim().slice(0, 2_000) };
}

export function stateId(repo, prNumber, headSha) {
  return crypto.createHash('sha256').update(`${repo}:${prNumber}:${headSha}`).digest('hex').slice(0, 20);
}
