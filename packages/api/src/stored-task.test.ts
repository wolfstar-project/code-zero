import { describe, expect, it } from 'vitest';

import { parseStoredTask } from './stored-task.js';

const TIMESTAMP = '2026-11-20T10:00:00.000Z';

/** A Finding as a Task stored before the Findings list kept it, without its change risk. */
const LEGACY_FINDING_WITHOUT_RISK = {
  id: 'cz_legacy_finding_1',
  title: 'Guard the null return in the loader',
  explanation: 'load() returns null but callers dereference it.',
  severity: 'high',
  confidence: 0.92,
  valid: true,
  evidence: ['`return null;` in src/user.ts'],
  files: ['src/user.ts'],
  verdict: 'accepted',
  rejectionReasons: [],
};

const LEGACY_CHECK = {
  command: 'pnpm run test',
  exitCode: 0,
  stdout: 'ok',
  stderr: '',
  durationMs: 10,
};

const RUNNER = { kind: 'local', isolated: false, writable: false, network: 'none' };

const USAGE = {
  modelCalls: 1,
  inputTokens: 10,
  outputTokens: 5,
  totalTokens: 15,
  latencyMs: 20,
  costUsd: 0,
  models: {},
};

/** A record exactly as `PersistentTaskStore` wrote it before plan 2A. */
function legacyRecord(finding: Record<string, unknown> | null): Record<string, unknown> {
  return {
    id: 'cz_legacy',
    repository: 'acme/app',
    status: 'needs-human',
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    events: [{ state: 'queued', message: 'Queued', timestamp: TIMESTAMP }],
    result: {
      id: 'cz_legacy',
      state: 'needs-human',
      verdict: finding ? 'accepted' : 'inconclusive',
      verified: false,
      finding,
      plan: [],
      acceptanceCriteria: [],
      checks: [LEGACY_CHECK, { ...LEGACY_CHECK, exitCode: 1 }],
      changedFiles: [],
      attempts: 1,
      events: [],
      usage: USAGE,
      runner: RUNNER,
      summary: 'A summary',
    },
    evidence: {
      taskId: 'cz_legacy',
      state: 'needs-human',
      verdict: finding ? 'accepted' : 'inconclusive',
      verified: false,
      mode: 'suggest',
      trigger: 'feedback',
      source: null,
      issue: null,
      runner: RUNNER,
      finding,
      plan: [],
      acceptanceCriteria: [],
      changedFiles: [],
      checks: [LEGACY_CHECK],
      attempts: 1,
      transitions: [],
      summary: 'A summary',
    },
  };
}

const LEGACY_RECORD = legacyRecord({ ...LEGACY_FINDING_WITHOUT_RISK, changeRisk: 'behavioral' });

describe('parseStoredTask', () => {
  it('reads a Task stored before the Findings list', () => {
    const task = parseStoredTask(LEGACY_RECORD);
    expect(task?.result?.findings).toEqual([{ ...LEGACY_FINDING_WITHOUT_RISK, location: null }]);
    expect(task?.result?.changeRisk).toBe('behavioral');
    expect(task?.result?.checks.every((check) => check.kind === null)).toBe(true);
    expect(task?.result).not.toHaveProperty('finding');
    expect(task?.evidence?.findings).toHaveLength(1);
    expect(task?.evidence?.changeRisk).toBe('behavioral');
    expect(task?.evidence?.checks).toEqual([{ ...LEGACY_CHECK, kind: null }]);
    expect(task?.mode).toBe('suggest');
    expect(task).not.toHaveProperty('subject');
  });

  it('reads a legacy Task with no finding as no Findings', () => {
    const task = parseStoredTask(legacyRecord(null));
    expect(task?.result?.findings).toEqual([]);
    expect(task?.result?.changeRisk).toBeNull();
    expect(task?.evidence?.findings).toEqual([]);
    expect(task?.evidence?.changeRisk).toBeNull();
  });

  it('reads a legacy Task that never finished, with no Mode', () => {
    const task = parseStoredTask({
      id: 'cz_queued',
      repository: 'acme/app',
      status: 'queued',
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      events: [],
    });
    expect(task).toEqual({
      id: 'cz_queued',
      repository: 'acme/app',
      status: 'queued',
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      events: [],
    });
  });

  it('keeps the Mode and the pull request a Task recorded', () => {
    const subject = {
      _tag: 'PullRequest',
      provider: 'github',
      owner: 'acme',
      repo: 'app',
      number: 7,
      details: { title: 'Fix load', author: 'alice', url: 'https://github.com/acme/app/pull/7' },
    };
    const task = parseStoredTask({ ...LEGACY_RECORD, mode: 'observe', subject });
    expect(task?.mode).toBe('observe');
    expect(task?.subject).toEqual(subject);
  });

  it('keeps the issue a Task recorded', () => {
    const subject = {
      _tag: 'Issue',
      owner: 'acme',
      repo: 'app',
      number: 12,
      title: 'Guard the null return',
      url: 'https://github.com/acme/app/issues/12',
    };
    expect(parseStoredTask({ ...LEGACY_RECORD, subject })?.subject).toEqual(subject);
  });

  it('reads a Task stored after the change unchanged', () => {
    const current = parseStoredTask(LEGACY_RECORD);
    expect(parseStoredTask(structuredClone(current))).toEqual(current);
  });

  it('refuses a record without the Task fields', () => {
    expect(parseStoredTask({ id: 'x' })).toBeUndefined();
    expect(parseStoredTask(null)).toBeUndefined();
    expect(parseStoredTask([])).toBeUndefined();
  });

  it('refuses a record whose recorded fields are malformed', () => {
    expect(parseStoredTask({ ...LEGACY_RECORD, status: 'paused' })).toBeUndefined();
    expect(parseStoredTask({ ...LEGACY_RECORD, mode: 'yolo' })).toBeUndefined();
    expect(parseStoredTask({ ...LEGACY_RECORD, subject: { _tag: 'Commit' } })).toBeUndefined();
    expect(parseStoredTask({ ...LEGACY_RECORD, result: 'done' })).toBeUndefined();
  });
});
