import { describe, expect, it } from 'vitest';

import {
  MemoryTaskStore,
  PersistentTaskStore,
  type KeyValueStorage,
  type StoredTask,
} from './control-plane.js';
import {
  parseStoredTask,
  reportOnce,
  type StoredTaskRead,
  type StoredTaskReport,
} from './stored-task.js';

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
function legacyRecord(
  finding: Record<string, unknown> | null,
  options: { summary?: string; beforeIssueTasks?: boolean } = {},
): Record<string, unknown> {
  const summary = options.summary ?? 'A summary';
  const issueFields = options.beforeIssueTasks ? {} : { acceptanceCriteria: [] };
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
      ...issueFields,
      checks: [LEGACY_CHECK, { ...LEGACY_CHECK, exitCode: 1 }],
      changedFiles: [],
      attempts: 1,
      events: [],
      usage: USAGE,
      runner: RUNNER,
      summary,
    },
    evidence: {
      taskId: 'cz_legacy',
      state: 'needs-human',
      verdict: finding ? 'accepted' : 'inconclusive',
      verified: false,
      mode: 'suggest',
      trigger: 'feedback',
      source: null,
      ...(options.beforeIssueTasks ? {} : { issue: null }),
      runner: RUNNER,
      finding,
      plan: [],
      ...issueFields,
      changedFiles: [],
      checks: [LEGACY_CHECK],
      attempts: 1,
      transitions: [],
      summary,
    },
  };
}

const LEGACY_RECORD = legacyRecord({ ...LEGACY_FINDING_WITHOUT_RISK, changeRisk: 'behavioral' });

/** The Task a read produced, or undefined when the record was refused. */
function taskOf(read: StoredTaskRead): StoredTask | undefined {
  return read._tag === 'Read' ? read.task : undefined;
}

const PULL_REQUEST_SUBJECT = {
  _tag: 'PullRequest',
  provider: 'github',
  owner: 'acme',
  repo: 'app',
  number: 7,
  details: { title: 'Fix load', author: 'alice', url: 'https://github.com/acme/app/pull/7' },
};

const ISSUE_SUBJECT = {
  _tag: 'Issue',
  owner: 'acme',
  repo: 'app',
  number: 12,
  title: 'Guard the null return',
  url: 'https://github.com/acme/app/issues/12',
};

describe('parseStoredTask', () => {
  it('reads a Task stored before the Findings list', () => {
    const task = taskOf(parseStoredTask(LEGACY_RECORD));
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
    const task = taskOf(parseStoredTask(legacyRecord(null)));
    expect(task?.result?.findings).toEqual([]);
    expect(task?.result?.changeRisk).toBeNull();
    expect(task?.evidence?.findings).toEqual([]);
    expect(task?.evidence?.changeRisk).toBeNull();
  });

  it('reads a Task stored before issue Tasks existed', () => {
    const task = taskOf(parseStoredTask(legacyRecord(null, { beforeIssueTasks: true })));
    expect(task?.result?.acceptanceCriteria).toEqual([]);
    expect(task?.evidence?.acceptanceCriteria).toEqual([]);
    expect(task?.evidence?.issue).toBeNull();
  });

  it('reads a legacy Task that never finished, with no Mode', () => {
    const record = {
      id: 'cz_queued',
      repository: 'acme/app',
      status: 'queued',
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      events: [],
    };
    expect(parseStoredTask(record)).toEqual({ _tag: 'Read', task: record, dropped: [] });
  });

  it('keeps the Mode and the pull request a Task recorded', () => {
    const task = taskOf(
      parseStoredTask({ ...LEGACY_RECORD, mode: 'observe', subject: PULL_REQUEST_SUBJECT }),
    );
    expect(task?.mode).toBe('observe');
    expect(task?.subject).toEqual(PULL_REQUEST_SUBJECT);
  });

  it('keeps the issue a Task recorded', () => {
    expect(taskOf(parseStoredTask({ ...LEGACY_RECORD, subject: ISSUE_SUBJECT }))?.subject).toEqual(
      ISSUE_SUBJECT,
    );
  });

  it('reads a Task stored after the change unchanged', () => {
    const current = taskOf(parseStoredTask(LEGACY_RECORD));
    expect(taskOf(parseStoredTask(structuredClone(current)))).toEqual(current);
  });

  it('refuses a record without the Task fields', () => {
    expect(parseStoredTask({ id: 'x' })._tag).toBe('Refused');
    expect(parseStoredTask(null)._tag).toBe('Refused');
    expect(parseStoredTask([])._tag).toBe('Refused');
  });

  it('refuses a record whose recorded fields are malformed, and names the fields', () => {
    expect(parseStoredTask({ ...LEGACY_RECORD, status: 'paused' })).toEqual({
      _tag: 'Refused',
      problems: [{ path: 'status', code: 'invalid_value' }],
    });
    expect(parseStoredTask({ ...LEGACY_RECORD, mode: 'yolo' })._tag).toBe('Refused');
    expect(parseStoredTask({ ...LEGACY_RECORD, result: 'done' })._tag).toBe('Refused');
  });

  it('reads a Task whose subject is malformed without the subject, and names it', () => {
    const read = parseStoredTask({ ...LEGACY_RECORD, subject: { _tag: 'Commit' } });
    expect(read._tag).toBe('Read');
    expect(taskOf(read)?.id).toBe('cz_legacy');
    expect(taskOf(read)).not.toHaveProperty('subject');
    expect(read._tag === 'Read' && read.dropped.map((entry) => entry.path)).toEqual([
      'subject._tag',
    ]);
  });

  it.each([['javascript:alert(1)'], ['http://github.com/acme/app/pull/7'], ['not a url']])(
    'never reads a pull request or issue link %s',
    (url) => {
      const pullRequest = {
        ...PULL_REQUEST_SUBJECT,
        details: { ...PULL_REQUEST_SUBJECT.details, url },
      };
      for (const subject of [pullRequest, { ...ISSUE_SUBJECT, url }]) {
        const read = parseStoredTask({ ...LEGACY_RECORD, subject });
        expect(taskOf(read)).toBeDefined();
        expect(taskOf(read)).not.toHaveProperty('subject');
      }
    },
  );
});

/** A storage that holds `records` under their Task keys. */
function storageWith(records: Record<string, unknown>): KeyValueStorage {
  const values = new Map(Object.entries(records));
  return {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => void values.set(key, value),
    getKeys: async (base = '') => [...values.keys()].filter((key) => key.startsWith(base)),
  };
}

const PRIVATE_TEXT = 'export const apiKey = readPrivateValue();';

describe('a store that reads a record it cannot parse', () => {
  const refused = {
    ...legacyRecord(null, { summary: PRIVATE_TEXT }),
    id: 'cz_refused',
    status: 'archived-by-a-newer-version',
  };

  it('reports the key and the failing fields once, and no value', async () => {
    const reports: StoredTaskReport[] = [];
    const store = new PersistentTaskStore(
      storageWith({ 'tasks:cz_refused': refused, 'tasks:cz_legacy': LEGACY_RECORD }),
      [],
      undefined,
      (report) => reports.push(report),
    );
    await expect(store.get('cz_refused')).resolves.toBeUndefined();
    expect(reports).toEqual([
      {
        _tag: 'Refused',
        key: 'tasks:cz_refused',
        problems: [{ path: 'status', code: 'invalid_value' }],
      },
    ]);
    expect(JSON.stringify(reports)).not.toContain('archived-by-a-newer-version');
    expect(JSON.stringify(reports)).not.toContain(PRIVATE_TEXT);

    reports.length = 0;
    const listed = await store.list();
    expect(listed.map((task) => task.id)).toEqual(['cz_legacy']);
    expect(reports).toEqual([
      {
        _tag: 'Refused',
        key: 'tasks:cz_refused',
        problems: [{ path: 'status', code: 'invalid_value' }],
      },
    ]);
  });

  it('reports a dropped subject and keeps the Task', async () => {
    const reports: StoredTaskReport[] = [];
    const store = new PersistentTaskStore(
      storageWith({
        'tasks:cz_legacy': { ...LEGACY_RECORD, subject: { ...ISSUE_SUBJECT, url: 'javascript:x' } },
      }),
      [],
      undefined,
      (report) => reports.push(report),
    );
    const task = await store.get('cz_legacy');
    expect(task?.id).toBe('cz_legacy');
    expect(task).not.toHaveProperty('subject');
    expect(reports).toEqual([
      {
        _tag: 'Dropped',
        key: 'tasks:cz_legacy',
        problems: [{ path: 'subject.url', code: 'custom' }],
      },
    ]);
    expect(JSON.stringify(reports)).not.toContain('javascript:x');
  });

  it('names the failing fields when it refuses to write a record, and no value', async () => {
    const store = new MemoryTaskStore(() => undefined);
    const parsed = taskOf(parseStoredTask(LEGACY_RECORD));
    if (!parsed) throw new Error('The fixture is a Task');
    const invalid = { ...parsed, id: 'cz_bad' };
    Object.assign(invalid, { status: 'archived-by-a-newer-version' });
    const failure = await store.save(invalid).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(String(failure)).toContain('status (invalid_value)');
    expect(String(failure)).not.toContain('archived-by-a-newer-version');
  });
});

/** A problem with the field at `path`. */
function problem(path: string) {
  return { path, code: 'invalid_value' };
}

/** A refusal of the record at `key` for its status. */
function refusal(key: string): StoredTaskReport {
  return { _tag: 'Refused', key, problems: [problem('status')] };
}

describe('reportOnce', () => {
  const refusedAs = (status: string) => ({ ...LEGACY_RECORD, id: 'cz_refused', status });

  it('reports a refused record once, however often the store lists it', async () => {
    const reports: StoredTaskReport[] = [];
    const store = new PersistentTaskStore(
      storageWith({ 'tasks:cz_refused': refusedAs('archived') }),
      [],
      undefined,
      reportOnce((report) => reports.push(report)),
    );
    await store.list();
    await store.list();
    await store.get('cz_refused');
    expect(reports).toHaveLength(1);
  });

  it('reports a record again when it fails on other fields', () => {
    const reports: StoredTaskReport[] = [];
    const report = reportOnce((entry) => reports.push(entry));
    report({ _tag: 'Refused', key: 'tasks:a', problems: [problem('status')] });
    report({ _tag: 'Refused', key: 'tasks:a', problems: [problem('status')] });
    report({ _tag: 'Refused', key: 'tasks:a', problems: [problem('mode')] });
    report({ _tag: 'Dropped', key: 'tasks:a', problems: [problem('mode')] });
    expect(reports.map((entry) => [entry._tag, entry.problems[0]?.path])).toEqual([
      ['Refused', 'status'],
      ['Refused', 'mode'],
      ['Dropped', 'mode'],
    ]);
  });

  it('remembers at most `capacity` records, forgetting the oldest first', () => {
    const reports: StoredTaskReport[] = [];
    const report = reportOnce((entry) => reports.push(entry), { capacity: 2 });
    for (const key of ['tasks:a', 'tasks:b', 'tasks:c', 'tasks:c', 'tasks:a']) report(refusal(key));
    expect(reports.map((entry) => entry.key)).toEqual(['tasks:a', 'tasks:b', 'tasks:c', 'tasks:a']);
  });
});
