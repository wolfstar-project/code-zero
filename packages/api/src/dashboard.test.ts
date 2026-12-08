import type { TaskResult } from '@code-zero/shared';
import { describe, expect, it } from 'vitest';

import type { StoredTask } from './control-plane.js';
import { scopedOverview, toDashboardTask } from './dashboard.js';
import type { TaskScope } from './task-access.js';

const TIMESTAMP = '2026-08-09T10:00:00.000Z';

/** Every Task is visible to an operator token, so these cases pin the counters alone. */
const OPERATOR: TaskScope = { _tag: 'Operator', name: 'release-manager' };

const MEMBER_OF_A: TaskScope = {
  _tag: 'Member',
  userId: 'usr_1',
  organizationId: 'org_a',
  membership: { role: 'member', managesPolicy: false, approvesTasks: false },
  administrator: false,
};

function task(id: string, overrides: Partial<StoredTask> = {}): StoredTask {
  return {
    id,
    repository: 'acme/app',
    status: 'queued',
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    events: [],
    ...overrides,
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

describe('scopedOverview', () => {
  it('reports an empty control plane without inventing counters', () => {
    expect(scopedOverview(OPERATOR, [])).toEqual({
      tasks: [],
      active: 0,
      queued: 0,
      awaitingApproval: 0,
      totalTokens: 0,
      costUsd: 0,
    });
  });

  it('counts queued and running work separately', () => {
    const overview = scopedOverview(OPERATOR, [
      task('cz_1'),
      task('cz_2', { status: 'running' }),
      task('cz_3', { status: 'completed' }),
    ]);
    expect(overview).toMatchObject({ queued: 1, active: 1 });
  });

  it('counts only undecided human reviews as awaiting approval', () => {
    const decided = task('cz_2', {
      status: 'needs-human',
      approval: {
        decision: 'approved',
        actor: 'operator',
        comment: null,
        decidedAt: TIMESTAMP,
      },
    });
    const overview = scopedOverview(OPERATOR, [task('cz_1', { status: 'needs-human' }), decided]);
    expect(overview.awaitingApproval).toBe(1);
  });

  it('totals usage across finished runs and ignores runs that never reported any', () => {
    const overview = scopedOverview(OPERATOR, [
      task('cz_1', { status: 'completed', result: finished(100, 0.25) }),
      task('cz_2', { status: 'completed', result: finished(50, 0.5) }),
      task('cz_3'),
    ]);
    expect(overview).toMatchObject({ totalTokens: 150, costUsd: 0.75 });
  });

  it('lists and counts only the Tasks the scope may read', () => {
    const overview = scopedOverview(MEMBER_OF_A, [
      task('cz_a', { organizationId: 'org_a', status: 'running', result: finished(10, 0.1) }),
      task('cz_b', { organizationId: 'org_b', status: 'running', result: finished(99, 9) }),
      task('cz_self', { status: 'queued' }),
    ]);
    expect(overview).toEqual({
      tasks: [expect.objectContaining({ id: 'cz_a' })],
      active: 1,
      queued: 0,
      awaitingApproval: 0,
      totalTokens: 10,
      costUsd: 0.1,
    });
  });

  it('shows nothing to a scope that may read no Task', () => {
    expect(scopedOverview({ _tag: 'Nobody', userId: 'usr_1' }, [task('cz_self')]).tasks).toEqual(
      [],
    );
  });
});

describe('toDashboardTask', () => {
  it('keeps what the dashboard shows and drops the evidence and the changed-file snapshot', () => {
    const stored = task('cz_1', {
      organizationId: 'org_a',
      status: 'completed',
      result: finished(1, 0),
      changedFileSnapshot: [{ path: 'src/a.ts', contentBase64: 'c2VjcmV0' }],
      evidence: {
        taskId: 'cz_1',
        state: 'completed',
        verdict: 'accepted',
        verified: true,
        mode: 'observe',
        trigger: 'feedback',
        source: null,
        issue: null,
        runner: { kind: 'local', isolated: false, writable: false, network: 'none' },
        findings: [],
        changeRisk: null,
        plan: [],
        acceptanceCriteria: [],
        changedFiles: ['src/a.ts'],
        checks: [],
        attempts: 1,
        transitions: [],
        summary: 'done',
      },
    });
    const { evidence: _evidence, changedFileSnapshot: _snapshot, ...shown } = stored;
    expect(toDashboardTask(stored)).toEqual(shown);
  });

  it('leaves absent fields absent for a Task stored without them', () => {
    expect(toDashboardTask(task('cz_1'))).toEqual(task('cz_1'));
    expect(toDashboardTask(task('cz_1'))).not.toHaveProperty('organizationId');
  });
});
