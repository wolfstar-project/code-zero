import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vitest';

import { repositoryErrorKey } from './errors';

describe('repositoryErrorKey', () => {
  it('names GitHub when the provider did not answer', () => {
    expect(repositoryErrorKey(new ORPCError('BAD_GATEWAY', { message: 'upstream detail' }))).toBe(
      'unreachable',
    );
  });

  it('names the role when the server refuses the caller', () => {
    expect(repositoryErrorKey(new ORPCError('FORBIDDEN'))).toBe('forbidden');
  });

  it('never reads the message, and falls back for anything else', () => {
    expect(repositoryErrorKey(new ORPCError('BAD_REQUEST', { message: 'BAD_GATEWAY' }))).toBe(
      'generic',
    );
    expect(repositoryErrorKey(new Error('boom'))).toBe('generic');
    expect(repositoryErrorKey(undefined)).toBe('generic');
  });
});
