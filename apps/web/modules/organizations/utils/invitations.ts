import type { OrganizationInvitation } from '../types/organization.js';

/**
 * The pending Invitations in an `invite.list` answer, parsed once. A malformed row is dropped. The
 * server's `pending` filter also answers expired rows, and reports them as `expired`.
 */
export function parsePendingInvitations(rows: unknown): OrganizationInvitation[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: unknown) => {
    if (
      typeof row !== 'object' ||
      row === null ||
      !('id' in row && 'email' in row && 'organizationRole' in row && 'status' in row)
    )
      return [];
    const { id, email, organizationRole: role, status } = row;
    return status === 'pending' &&
      typeof id === 'string' &&
      typeof email === 'string' &&
      typeof role === 'string'
      ? [{ id, email, role }]
      : [];
  });
}
