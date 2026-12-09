import type { TaskApproval, TaskDetail } from '@code-zero/api';
import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vitest';

import { decisionFailure, decisionView, isTaskGone } from './decision';

const approval: TaskApproval = {
  decision: 'approved',
  actor: 'Mara Okafor',
  comment: null,
  decidedAt: '2026-12-03T11:00:00.000Z',
};

type Input = Pick<TaskDetail, 'decision' | 'approval' | 'status'>;

describe('decisionView', () => {
  const cases: readonly [string, Input, ReturnType<typeof decisionView>][] = [
    [
      'opens for an owner of a waiting Task',
      { decision: { _tag: 'Open' }, status: 'needs-human' },
      { _tag: 'Open' },
    ],
    [
      'records an Approval the owner may read',
      { decision: { _tag: 'Decided', approval }, approval, status: 'needs-human' },
      { _tag: 'Recorded', approval },
    ],
    [
      'disables the controls for a member and names the role',
      { decision: { _tag: 'Closed', reason: 'role' }, status: 'needs-human' },
      { _tag: 'Disabled', reasonKey: 'dashboard.decision.closed.role' },
    ],
    [
      'names the administrators for a Task with no Organization',
      { decision: { _tag: 'Closed', reason: 'administrators-only' }, status: 'needs-human' },
      { _tag: 'Disabled', reasonKey: 'dashboard.decision.closed.administratorsOnly' },
    ],
    [
      'shows no bar for a Task that does not wait',
      { decision: { _tag: 'Closed', reason: 'not-awaiting-review' }, status: 'completed' },
      { _tag: 'None' },
    ],
    [
      'shows the recorded Approval to a member, who gets Closed: role',
      { decision: { _tag: 'Closed', reason: 'role' }, approval, status: 'needs-human' },
      { _tag: 'Recorded', approval },
    ],
    [
      'shows no bar to a member for a Task that does not wait',
      { decision: { _tag: 'Closed', reason: 'role' }, status: 'completed' },
      { _tag: 'None' },
    ],
  ];

  it.each(cases)('%s', (_name, input, expected) => {
    expect(decisionView(input)).toEqual(expected);
  });

  it('keeps a reason key for a waiting Task the server closed as not awaiting review', () => {
    expect(
      decisionView({
        decision: { _tag: 'Closed', reason: 'not-awaiting-review' },
        status: 'needs-human',
      }),
    ).toEqual({ _tag: 'Disabled', reasonKey: 'dashboard.decision.closed.notAwaitingReview' });
  });
});

describe('decisionFailure', () => {
  it.each([
    ['CONFLICT', 'conflict'],
    ['NOT_IMPLEMENTED', 'unavailable'],
    ['PRECONDITION_FAILED', 'not-waiting'],
    ['NOT_FOUND', 'gone'],
    ['FORBIDDEN', 'forbidden'],
    ['INTERNAL_SERVER_ERROR', 'unknown'],
  ] as const)('maps %s to %s', (code, expected) => {
    expect(decisionFailure(new ORPCError(code))).toBe(expected);
  });

  it('maps an error that is not an oRPC error to unknown', () => {
    expect(decisionFailure(new TypeError('Failed to fetch'))).toBe('unknown');
  });
});

describe('isTaskGone', () => {
  it('reads BAD_REQUEST as a Task that cannot be read', () => {
    expect(isTaskGone(new ORPCError('BAD_REQUEST'))).toBe(true);
  });

  it.each(['INTERNAL_SERVER_ERROR', 'UNAUTHORIZED', 'SERVICE_UNAVAILABLE'] as const)(
    'keeps %s as a failure that may pass',
    (code) => {
      expect(isTaskGone(new ORPCError(code))).toBe(false);
    },
  );

  it('keeps a network failure as a failure that may pass', () => {
    expect(isTaskGone(new TypeError('Failed to fetch'))).toBe(false);
  });
});
