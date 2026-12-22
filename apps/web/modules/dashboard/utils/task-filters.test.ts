import { describe, expect, it } from 'vitest';

import { queryFromTaskFilters, taskFiltersFromQuery, withDay } from './task-filters';

/** The local start and end of a day, as the Tasks page sends them. */
const startOf = (year: number, month: number, day: number): string =>
  new Date(year, month - 1, day, 0, 0, 0, 0).toISOString();
const endOf = (year: number, month: number, day: number): string =>
  new Date(year, month - 1, day, 23, 59, 59, 999).toISOString();

describe('taskFiltersFromQuery', () => {
  it('reads repeated states and Modes from the URL', () => {
    expect(taskFiltersFromQuery({ state: ['needs-human', 'failed'], mode: 'suggest' })).toEqual({
      status: ['needs-human', 'failed'],
      mode: ['suggest'],
    });
  });

  it('reads every Mode, fix and autonomous included', () => {
    expect(
      taskFiltersFromQuery({ mode: ['observe', 'suggest', 'fix', 'autonomous'] }).mode,
    ).toEqual(['observe', 'suggest', 'fix', 'autonomous']);
  });

  it('reads the repository as typed, trimmed', () => {
    expect(taskFiltersFromQuery({ repository: '  Acme/Web ' })).toEqual({
      repository: 'Acme/Web',
    });
  });

  it('reads a day range as the start of the first day and the end of the last', () => {
    expect(taskFiltersFromQuery({ from: '2026-12-01', to: '2026-12-03' })).toEqual({
      createdFrom: startOf(2026, 12, 1),
      createdTo: endOf(2026, 12, 3),
    });
  });

  it('reads the cursor', () => {
    expect(taskFiltersFromQuery({ after: '2026-12-01T10:00:00.000Z|task-0009' })).toEqual({
      cursor: '2026-12-01T10:00:00.000Z|task-0009',
    });
  });

  it('drops unknown states, Modes and malformed dates', () => {
    expect(
      taskFiltersFromQuery({
        state: ['nope', 'running', ''],
        mode: ['loud', null],
        from: '2026-13-01',
        to: '2026-02-30',
        repository: '   ',
        after: '',
      }),
    ).toEqual({ status: ['running'] });
    expect(taskFiltersFromQuery({ from: '01/12/2026', to: '2026-12-1' })).toEqual({});
  });

  it('keeps one of a repeated state', () => {
    expect(taskFiltersFromQuery({ state: ['failed', 'failed'] })).toEqual({ status: ['failed'] });
  });

  it('drops a range whose start is after its end', () => {
    expect(taskFiltersFromQuery({ from: '2026-12-05', to: '2026-12-01', state: 'failed' })).toEqual(
      { status: ['failed'] },
    );
  });

  it('reads an empty URL as no filter', () => {
    expect(taskFiltersFromQuery({})).toEqual({});
  });
});

describe('queryFromTaskFilters', () => {
  it('writes only the filters that are set', () => {
    expect(queryFromTaskFilters({})).toEqual({});
    expect(queryFromTaskFilters({ status: ['failed'], mode: ['fix', 'autonomous'] })).toEqual({
      state: ['failed'],
      mode: ['fix', 'autonomous'],
    });
  });

  it('keeps the day of a range, not an ISO string', () => {
    expect(
      queryFromTaskFilters({ createdFrom: startOf(2026, 12, 1), createdTo: endOf(2026, 12, 3) }),
    ).toEqual({ from: '2026-12-01', to: '2026-12-03' });
  });

  it('round-trips filters through the URL', () => {
    const url = {
      repository: 'acme/web',
      state: ['needs-human', 'failed'],
      mode: ['suggest'],
      from: '2026-12-01',
      to: '2026-12-03',
      after: '2026-12-01T10:00:00.000Z|task-0009',
    };
    expect(queryFromTaskFilters(taskFiltersFromQuery(url))).toEqual(url);

    const filters = taskFiltersFromQuery(url);
    expect(taskFiltersFromQuery(queryFromTaskFilters(filters))).toEqual(filters);
  });
});

describe('withDay', () => {
  it('sets one bound and keeps the other', () => {
    expect(withDay({ from: '2026-12-01', to: '2026-12-05' }, 'from', '2026-12-02')).toEqual({
      from: '2026-12-02',
      to: '2026-12-05',
    });
  });

  it('moves the end to the new start when the start passes it', () => {
    expect(withDay({ from: '2026-12-01', to: '2026-12-05' }, 'from', '2026-12-09')).toEqual({
      from: '2026-12-09',
      to: '2026-12-09',
    });
  });

  it('moves the start to the new end when the end comes before it', () => {
    expect(withDay({ from: '2026-12-05', state: ['failed'] }, 'to', '2026-12-01')).toEqual({
      from: '2026-12-01',
      to: '2026-12-01',
      state: ['failed'],
    });
  });

  it('clears a bound for an empty day', () => {
    expect(withDay({ from: '2026-12-01' }, 'from', '')).toEqual({});
  });
});
