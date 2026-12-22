import { describe, expect, it } from 'vitest';

import { parsePendingInvitations } from './invitations.js';

const ROW = { id: 'i1', email: 'new@acme.dev', organizationRole: 'admin', status: 'pending' };

describe('parsePendingInvitations', () => {
  it('reads a pending row', () => {
    expect(parsePendingInvitations([ROW])).toEqual([
      { id: 'i1', email: 'new@acme.dev', role: 'admin' },
    ]);
  });

  it('drops an expired row', () => {
    expect(parsePendingInvitations([{ ...ROW, status: 'expired' }])).toEqual([]);
  });

  it('drops malformed rows and keeps the rest', () => {
    const rows = [
      null,
      'row',
      { ...ROW, id: 7 },
      { ...ROW, email: null },
      { ...ROW, organizationRole: undefined },
      ROW,
    ];

    expect(parsePendingInvitations(rows)).toHaveLength(1);
  });

  it('reads nothing from an answer that is not a list', () => {
    expect(parsePendingInvitations(undefined)).toEqual([]);
  });
});
