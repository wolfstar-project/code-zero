import type { DashboardTask, TaskSubject } from '@code-zero/api';
import type { CheckResult, Finding, TaskResult, Verdict } from '@code-zero/shared';
import { describe, expect, it } from 'vitest';

import {
  checkPassed,
  checkTally,
  findingTally,
  inboxTasks,
  recentTasks,
  subjectLine,
  todayUsage,
} from './task-view';

function task(id: string, overrides: Partial<DashboardTask> = {}): DashboardTask {
  return {
    id,
    repository: 'acme/api',
    status: 'completed',
    createdAt: '2026-12-03T09:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
    events: [],
    ...overrides,
  };
}

function waiting(id: string, time: string): DashboardTask {
  return task(id, { status: 'needs-human', updatedAt: `2026-12-03T${time}:00.000Z` });
}

function check(exitCode: number): CheckResult & { readonly outcome?: 'pass' | 'fail' } {
  return { kind: null, command: 'aube test', exitCode, stdout: '', stderr: '', durationMs: 1 };
}

function finding(id: string, verdict: Verdict): Finding {
  return {
    id,
    verdict,
    rejectionReasons: [],
    title: id,
    explanation: id,
    severity: 'medium',
    confidence: 0.5,
    valid: verdict === 'accepted',
    evidence: [],
    files: [],
    location: null,
  };
}

function finished(totalTokens: number, costUsd: number): TaskResult {
  return {
    id: 'cz_run',
    state: 'completed',
    verdict: 'accepted',
    verified: true,
    findings: [],
    changeRisk: null,
    plan: [],
    acceptanceCriteria: [],
    checks: [],
    changedFiles: [],
    attempts: 1,
    events: [],
    usage: {
      modelCalls: 1,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens,
      latencyMs: 0,
      costUsd,
      models: {},
    },
    runner: { kind: 'local', isolated: false, writable: false, network: 'none' },
    summary: 'done',
  };
}

/** A Task created at a local wall-clock time, so the test holds in every timezone. */
function usedAt(
  local: readonly [number, number, number, number],
  tokens: number,
  costUsd: number,
): DashboardTask {
  const [year, month, day, hour] = local;
  return task(`used-${year}-${month}-${day}-${hour}`, {
    createdAt: new Date(year, month - 1, day, hour).toISOString(),
    result: finished(tokens, costUsd),
  });
}

describe('inboxTasks', () => {
  it('lists the Tasks that need a decision, oldest first', () => {
    const decided = task('c', {
      status: 'needs-human',
      approval: {
        decision: 'approved',
        actor: 'ada',
        comment: null,
        decidedAt: '2026-12-03T10:30:00.000Z',
      },
    });
    const tasks = [
      waiting('b', '10:05'),
      waiting('a', '10:01'),
      decided,
      task('d', { status: 'running' }),
    ];
    expect(inboxTasks(tasks).map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('does not reorder the input', () => {
    const tasks = [waiting('b', '10:05'), waiting('a', '10:01')];
    inboxTasks(tasks);
    expect(tasks.map((t) => t.id)).toEqual(['b', 'a']);
  });
});

describe('recentTasks', () => {
  it('keeps the limit, newest first', () => {
    const tasks = Array.from({ length: 25 }, (_, i) =>
      task(`t${i}`, { updatedAt: new Date(Date.UTC(2026, 11, 3, 0, i)).toISOString() }),
    );
    const recent = recentTasks(tasks, 20);
    expect(recent).toHaveLength(20);
    expect(recent[0]?.id).toBe('t24');
    expect(recent[19]?.id).toBe('t5');
  });
});

describe('checkPassed', () => {
  it('passes only on exit code 0', () => {
    expect(checkPassed({ exitCode: 0 })).toBe(true);
    expect(checkPassed({ exitCode: 124 })).toBe(false);
  });
});

describe('checkTally', () => {
  it('counts passed and failed Checks and says when there is none', () => {
    expect(checkTally([check(0), check(1), check(124)])).toEqual({ passed: 1, failed: 2 });
    expect(checkTally([])).toBeNull();
  });

  it('counts the outcome the server decided when a Check carries one', () => {
    expect(checkTally([{ ...check(1), outcome: 'pass' }])).toEqual({ passed: 1, failed: 0 });
  });
});

describe('findingTally', () => {
  it('tallies Findings by verdict', () => {
    const findings = [finding('a', 'accepted'), finding('b', 'rejected'), finding('c', 'accepted')];
    expect(findingTally(findings)).toEqual({ accepted: 2, rejected: 1, inconclusive: 0 });
  });
});

describe('subjectLine', () => {
  it('describes a pull request, an issue and no subject', () => {
    const pullRequest: TaskSubject = {
      _tag: 'PullRequest',
      provider: 'github',
      owner: 'acme',
      repo: 'api',
      number: 482,
      details: { title: 'Refresh tokens', author: 'ada', url: 'https://example.test/482' },
    };
    const bare: TaskSubject = { ...pullRequest, details: null };
    const issue: TaskSubject = {
      _tag: 'Issue',
      owner: 'acme',
      repo: 'api',
      number: 12,
      title: 'Crash on boot',
      url: 'https://example.test/12',
    };
    expect(subjectLine(pullRequest)).toEqual({
      kind: 'pull-request',
      number: 482,
      title: 'Refresh tokens',
    });
    expect(subjectLine(bare)).toEqual({ kind: 'pull-request', number: 482, title: null });
    expect(subjectLine(issue)).toEqual({ kind: 'issue', number: 12, title: 'Crash on boot' });
    expect(subjectLine(undefined)).toBeNull();
  });
});

describe('todayUsage', () => {
  it('adds only Tasks created on the viewer local day', () => {
    const now = new Date(2026, 11, 3, 12);
    const tasks = [usedAt([2026, 12, 3, 8], 1000, 0.5), usedAt([2026, 12, 2, 23], 9, 9)];
    expect(todayUsage(tasks, now)).toEqual({ tokens: 1000, costUsd: 0.5 });
  });
});

describe('a Task stored before the result, subject and mode existed', () => {
  it('reads without throwing', () => {
    const legacy = task('old');
    expect(subjectLine(legacy.subject)).toBeNull();
    expect(checkTally(legacy.result?.checks ?? [])).toBeNull();
    expect(todayUsage([legacy], new Date(2026, 11, 3, 12))).toEqual({ tokens: 0, costUsd: 0 });
    expect(inboxTasks([legacy])).toEqual([]);
  });
});
