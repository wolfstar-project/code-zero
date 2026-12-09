import { describe, expect, it } from 'vitest';

import { afterInstallPath, callbackErrorKey, callbackOutcome } from './callback';

describe('callbackOutcome', () => {
  it('completes with the three values GitHub sends back', () => {
    expect(
      callbackOutcome({ installation_id: '42', code: 'c', state: 's', setup_action: 'install' }),
    ).toEqual({ _tag: 'Complete', input: { state: 's', installationId: '42', code: 'c' } });
  });

  it('completes an update, which GitHub sends with the same values', () => {
    expect(
      callbackOutcome({ installation_id: '42', code: 'c', state: 's', setup_action: 'update' }),
    ).toMatchObject({ _tag: 'Complete' });
  });

  it('reports a request that waits for a GitHub owner', () => {
    expect(callbackOutcome({ installation_id: '42', setup_action: 'request', state: 's' })).toEqual(
      { _tag: 'Requested' },
    );
  });

  it('refuses a missing code, state or id', () => {
    const full = { installation_id: '42', code: 'c', state: 's' };
    expect(callbackOutcome({ ...full, code: undefined })).toEqual({ _tag: 'Invalid' });
    expect(callbackOutcome({ ...full, state: '' })).toEqual({ _tag: 'Invalid' });
    expect(callbackOutcome({ ...full, installation_id: null })).toEqual({ _tag: 'Invalid' });
    expect(callbackOutcome({})).toEqual({ _tag: 'Invalid' });
  });

  it('refuses repeated values', () => {
    expect(callbackOutcome({ installation_id: '42', code: ['a', 'b'], state: 's' })).toEqual({
      _tag: 'Invalid',
    });
  });

  it('refuses an installation id that is not a GitHub id', () => {
    expect(callbackOutcome({ installation_id: '0042', code: 'c', state: 's' })).toEqual({
      _tag: 'Invalid',
    });
    expect(callbackOutcome({ installation_id: 'abc', code: 'c', state: 's' })).toEqual({
      _tag: 'Invalid',
    });
  });
});

describe('afterInstallPath', () => {
  it('points at the home with the installation id', () => {
    expect(afterInstallPath({ id: 'inst_1' })).toBe('/?installation=inst_1');
  });

  it('encodes the id', () => {
    expect(afterInstallPath({ id: 'a&b' })).toBe('/?installation=a%26b');
  });
});

describe('callbackErrorKey', () => {
  it('names the cause from the oRPC code', () => {
    expect(callbackErrorKey('FORBIDDEN')).toBe('forbidden');
    expect(callbackErrorKey('CONFLICT')).toBe('conflict');
    expect(callbackErrorKey('BAD_GATEWAY')).toBe('unreachable');
  });

  it('sends a refused App credential to the operator copy, and anything else to generic', () => {
    expect(callbackErrorKey('INTERNAL_SERVER_ERROR')).toBe('unavailable');
    expect(callbackErrorKey('SOMETHING_ELSE')).toBe('generic');
    expect(callbackErrorKey('NOT_IMPLEMENTED')).toBe('unavailable');
    expect(callbackErrorKey(undefined)).toBe('generic');
  });
});
