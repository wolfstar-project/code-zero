// Imported explicitly rather than relying on Nuxt auto-imports, so the dependency stays visible at
// the call site; `nuxt typecheck` resolves either form.
import { useAuthClient, useUserSession } from '@onmax/nuxt-better-auth/composables';
import { useQueryClient } from '@tanstack/vue-query';
import { useState } from 'nuxt/app';

import type {
  ActiveMember,
  Organization,
  OrganizationMember,
  OrganizationRole,
} from '../types/organization.js';

/**
 * The translation key every failure renders: the server's own text is untrusted input, and the
 * page renders what this names.
 */
const GENERIC_ERROR = 'organizations.errors.generic';

/**
 * Better Auth client calls resolve with `{ data, error }` rather than rejecting on an API error.
 * Throwing the resolved error routes it through `run`'s shared handling, so a failed action
 * surfaces instead of looking successful with empty data. Checked inline at each call site
 * because a generic unwrap helper collapses the client's `{ data, error }` union to `{}`.
 */
function throwOnApiError(apiError: unknown): void {
  if (apiError) throw apiError;
}

/**
 * The Organization the session names as active. The plugin adds the field to the session, so the
 * session type may not declare it: it is read here once, as unknown, and anything but a string
 * means none.
 */
function sessionActiveOrganizationId(current: object | null | undefined): string | null {
  if (!current || !('activeOrganizationId' in current)) return null;
  return typeof current.activeOrganizationId === 'string' ? current.activeOrganizationId : null;
}

/**
 * Organization state for the dashboard.
 *
 * Wraps the Better Auth client so components deal in plain reactive state and a few actions
 * rather than in client-plugin call shapes. Every mutation refetches rather than patching local
 * state: the auth server owns membership and roles, and a locally patched list would diverge the
 * moment a call is rejected by a policy the dashboard cannot see.
 */
export function useOrganizations() {
  // Null in client-only mode before hydration, so every action guards on it rather than assuming
  // a client exists.
  const client = useAuthClient();
  const { session } = useUserSession();
  const queryClient = useQueryClient();

  const organizations = useState<Organization[]>('organizations', () => []);
  const activeOrganization = useState<Organization | null>('organizations:active', () => null);
  const members = useState<OrganizationMember[]>('organizations:members', () => []);
  /** The signed-in Member's own membership in the active Organization; null until it is read. */
  const activeMember = useState<ActiveMember | null>('organizations:active-member', () => null);
  const pending = useState('organizations:pending', () => false);
  const error = useState<string | null>('organizations:error', () => null);

  /**
   * Run one client call with shared pending and error handling.
   *
   * The null check lives here so each action stays a single call: before hydration there is no
   * client, and that is an ordinary "nothing to do yet" rather than an error to surface.
   */
  async function run<T>(
    action: (authClient: NonNullable<typeof client>) => Promise<T>,
  ): Promise<T | undefined> {
    if (!client) return undefined;
    pending.value = true;
    error.value = null;
    try {
      return await action(client);
    } catch {
      error.value = GENERIC_ERROR;
      return undefined;
    } finally {
      pending.value = false;
    }
  }

  async function refresh() {
    await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.list();
      throwOnApiError(apiError);
      organizations.value = data ?? [];
    });
    if (activeOrganization.value) return;
    // After a full page load the local state is empty while the session still names its active
    // Organization. Adopt that one: calling `setActive` with the first entry would overwrite it.
    const sessionId = sessionActiveOrganizationId(session.value);
    const fromSession = organizations.value.find((entry) => entry.id === sessionId);
    if (fromSession) {
      activeOrganization.value = fromSession;
      await Promise.all([refreshMembers(), refreshActiveMember()]);
      return;
    }
    // A fresh session arrives with no active organization while the switcher renders the first
    // entry, so the selection is synchronized here or members and invitations would stay
    // disabled until the user re-selects manually.
    const first = organizations.value[0];
    if (first) await setActive(first.id);
  }

  async function refreshMembers() {
    const organizationId = activeOrganization.value?.id;
    if (!organizationId) {
      members.value = [];
      return;
    }
    await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.listMembers({
        query: { organizationId },
      });
      throwOnApiError(apiError);
      members.value = data?.members ?? [];
    });
  }

  async function refreshActiveMember() {
    if (!activeOrganization.value) {
      activeMember.value = null;
      return;
    }
    await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.getActiveMember();
      throwOnApiError(apiError);
      activeMember.value = data ? { role: data.role } : null;
    });
  }

  async function setActive(organizationId: string) {
    const previous = activeOrganization.value?.id;
    const switched = await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.setActive({ organizationId });
      throwOnApiError(apiError);
      activeOrganization.value = data ?? null;
      return true;
    });
    // `resetQueries` rather than `invalidateQueries`: invalidation keeps the previous
    // Organization's rows on screen until the refetch answers, and the stream re-scopes only on
    // its next push. A reset drops them at once. Only a switch away from an Organization resets:
    // the first activation of a session has no previous rows, and a reset would drop the overview
    // that just loaded.
    if (switched && previous !== undefined && previous !== organizationId) {
      await queryClient.resetQueries();
    }
    await Promise.all([refreshMembers(), refreshActiveMember()]);
  }

  async function create(input: { name: string; slug: string }) {
    const created = await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.create(input);
      throwOnApiError(apiError);
      return data;
    });
    if (created) await refresh();
    return created;
  }

  /**
   * Invite an address into the active organization.
   *
   * Through Better Enrollment's `org-join` invite rather than the organization plugin's own
   * invitation, which the server does not serve: the link is mailed to the address alone and
   * redeemed on `/invite`, like every other invitation.
   */
  async function inviteMember(input: { email: string; role: OrganizationRole }) {
    const organizationId = activeOrganization.value?.id;
    if (!organizationId) return undefined;
    return run(async (authClient) => {
      const { data, error: apiError } = await authClient.invite.create({
        type: 'private',
        kind: 'org-join',
        email: input.email,
        organizationId,
        organizationRole: input.role,
      });
      throwOnApiError(apiError);
      return data;
    });
  }

  async function removeMember(memberIdOrEmail: string) {
    const organizationId = activeOrganization.value?.id;
    if (!organizationId) return;
    // Only refresh after a successful removal: refreshMembers() runs through `run()` too, which
    // clears `error` at its start, so an unconditional refresh would wipe out a failed removal's
    // error the moment the refresh itself succeeds.
    const removed = await run(async (authClient) => {
      const { error: apiError } = await authClient.organization.removeMember({
        memberIdOrEmail,
        organizationId,
      });
      throwOnApiError(apiError);
      return true;
    });
    if (removed) await refreshMembers();
  }

  return {
    organizations,
    activeOrganization,
    members,
    activeMember,
    pending,
    error,
    refresh,
    refreshMembers,
    setActive,
    create,
    inviteMember,
    removeMember,
  };
}
