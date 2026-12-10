import { ORPCError } from '@orpc/client';

/** The copy a failed Repositories call shows. Only the code decides; the message never shows. */
export type RepositoryErrorKey = 'unreachable' | 'forbidden' | 'generic';

export function repositoryErrorKey(error: unknown): RepositoryErrorKey {
  if (!(error instanceof ORPCError)) return 'generic';
  switch (error.code) {
    case 'BAD_GATEWAY':
      return 'unreachable';
    case 'FORBIDDEN':
      return 'forbidden';
    default:
      return 'generic';
  }
}
