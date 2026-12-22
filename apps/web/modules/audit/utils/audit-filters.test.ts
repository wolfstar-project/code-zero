import { describe, expect, it } from 'vitest';

import { auditFiltersFromQuery, matchesAuditFilters, queryFromAuditFilters } from './audit-filters';

describe('auditFiltersFromQuery', () => {
  it('trims the actor', () => {
    expect(auditFiltersFromQuery({ actor: ' ops@x ' })).toEqual({ actor: 'ops@x' });
  });

  it('drops an empty or blank value', () => {
    expect(auditFiltersFromQuery({ action: '' })).toEqual({});
    expect(auditFiltersFromQuery({ actor: '   ', action: 'task.created' })).toEqual({
      action: 'task.created',
    });
  });

  it('reads the first of a repeated value and ignores a bare key', () => {
    expect(auditFiltersFromQuery({ actor: ['a@x', 'b@x'] })).toEqual({ actor: 'a@x' });
    expect(auditFiltersFromQuery({ actor: null, action: [null, 'task.created'] })).toEqual({
      action: 'task.created',
    });
  });

  it('drops a value the server would refuse', () => {
    expect(auditFiltersFromQuery({ actor: 'a'.repeat(257) })).toEqual({});
    expect(auditFiltersFromQuery({ action: 'a'.repeat(129) })).toEqual({});
    expect(auditFiltersFromQuery({ actor: 'a'.repeat(256) })).toEqual({ actor: 'a'.repeat(256) });
  });
});

describe('queryFromAuditFilters', () => {
  it('writes only the filters that are set', () => {
    expect(queryFromAuditFilters({})).toEqual({});
    expect(queryFromAuditFilters({ actor: 'ops@x', action: 'task.created' })).toEqual({
      actor: 'ops@x',
      action: 'task.created',
    });
  });
});

describe('matchesAuditFilters', () => {
  const row = { actor: 'ops@x', action: 'user.sign_in' };

  it('keeps every row when no filter is set', () => {
    expect(matchesAuditFilters(row, {})).toBe(true);
  });

  it('matches the actor and the action exactly', () => {
    expect(matchesAuditFilters(row, { actor: 'ops@x' })).toBe(true);
    expect(matchesAuditFilters(row, { actor: 'ops' })).toBe(false);
    expect(matchesAuditFilters(row, { actor: 'OPS@X' })).toBe(false);
    expect(matchesAuditFilters(row, { action: 'user.sign_in' })).toBe(true);
    expect(matchesAuditFilters(row, { action: 'user.sign' })).toBe(false);
  });

  it('requires both filters to match', () => {
    expect(matchesAuditFilters(row, { actor: 'ops@x', action: 'task.created' })).toBe(false);
    expect(matchesAuditFilters(row, { actor: 'ops@x', action: 'user.sign_in' })).toBe(true);
  });
});
