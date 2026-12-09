import { organizationRoles } from '@code-zero/auth/access';

/**
 * Whether the Member manages the Organization: any role in `role` grants `policy: write`.
 *
 * Asked of `organizationRoles` from `@code-zero/auth/access`, which is free of database and server
 * imports, so the browser and the server's `roleGrants` read one definition and never a list of
 * role names. A Member can hold several comma-separated roles, as Better Auth stores them; one
 * that grants the action is enough. An unknown role grants nothing.
 */
export function managesOrganization(role: string | null): boolean {
  if (role === null) return false;
  return role
    .split(',')
    .map((name) => name.trim())
    .some((name) => {
      const definition = Object.entries(organizationRoles).find(([key]) => key === name)?.[1];
      const statements: Readonly<Record<string, readonly string[] | undefined>> =
        definition?.statements ?? {};
      return statements.policy?.includes('write') ?? false;
    });
}
