// Imported explicitly rather than relying on Nuxt auto-imports, so the dependency stays visible at
// the call site; `nuxt typecheck` resolves either form.
import { useAuthClient, useUserSession } from '@onmax/nuxt-better-auth/composables';
import { useQueryClient } from '@tanstack/vue-query';
import { useNuxtApp, useState } from 'nuxt/app';

import type {
  ActiveMember,
  Organization,
  OrganizationInvitation,
  OrganizationMember,
  OrganizationRole,
  OrganizationUpdate,
} from '../types/organization.js';
import { parsePendingInvitations } from '../utils/invitations.js';

/**
 * The translation key every failure renders: the server's own text is untrusted input, and the
 * page renders what this names.
 */
const GENERIC_ERROR = 'organizations.errors.generic';

/**
 * The list read in flight, per Nuxt app. The sidebar and an Organization page both ask on mount, and
 * one `organization.list` answers both. Kept off `useState`, which the server serializes.
 */
const refreshes = new WeakMap<object, Promise<void>>();

/** How the read of the Organizations and the first activation went. */
export type OrganizationsRead = 'pending' | 'loaded' | 'failed';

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
  const nuxtApp = useNuxtApp();

  const organizations = useState<Organization[]>('organizations', () => []);
  const activeOrganization = useState<Organization | null>('organizations:active', () => null);
  /** `loaded` with no active Organization means the account has none. */
  const organizationsRead = useState<OrganizationsRead>('organizations:read', () => 'pending');
  const members = useState<OrganizationMember[]>('organizations:members', () => []);
  /** How the read of the Members went, so an empty list is not shown before it answered. */
  const membersRead = useState<'pending' | 'loaded' | 'failed'>(
    'organizations:members-read',
    () => 'pending',
  );
  const invitations = useState<OrganizationInvitation[]>('organizations:invitations', () => []);
  /** The last read of the Invitations failed, so an empty list says nothing about them. */
  const invitationsFailed = useState('organizations:invitations-failed', () => false);
  /** The signed-in Member's own membership in the active Organization; null until it is read. */
  const activeMember = useState<ActiveMember | null>('organizations:active-member', () => null);
  /** The last read of the own membership failed, so the role is not coming by itself. */
  const activeMemberFailed = useState('organizations:active-member-failed', () => false);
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

  async function refreshList(): Promise<boolean> {
    const read = await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.list();
      throwOnApiError(apiError);
      organizations.value = data ?? [];
      return true;
    });
    return read === true;
  }

  function refresh(): Promise<void> {
    const running = refreshes.get(nuxtApp);
    if (running) return running;
    // Before hydration there is no client, so nothing is read and nothing failed.
    if (!client) return Promise.resolve();
    if (organizationsRead.value === 'failed') organizationsRead.value = 'pending';
    const next = readAndRecord().finally(() => refreshes.delete(nuxtApp));
    refreshes.set(nuxtApp, next);
    return next;
  }

  async function readAndRecord(): Promise<void> {
    const read = await readOrganizations();
    // A working Organization stays on screen: a failed read after it shows as `error`.
    organizationsRead.value = read || activeOrganization.value ? 'loaded' : 'failed';
  }

  /** False when there is still no answer about which Organization is active. */
  async function readOrganizations(): Promise<boolean> {
    const listed = await refreshList();
    if (activeOrganization.value) return true;
    if (!listed) return false;
    // After a full page load the local state is empty while the session still names its active
    // Organization. Adopt that one: calling `setActive` with the first entry would overwrite it.
    const sessionId = sessionActiveOrganizationId(session.value);
    const fromSession = organizations.value.find((entry) => entry.id === sessionId);
    if (fromSession) {
      activeOrganization.value = fromSession;
      await Promise.all([refreshMembers(), refreshActiveMember()]);
      return true;
    }
    // A fresh session arrives with no active organization while the switcher renders the first
    // entry, so the selection is synchronized here or members and invitations would stay
    // disabled until the user re-selects manually.
    const first = organizations.value[0];
    return first ? setActive(first.id) : true;
  }

  async function refreshMembers() {
    const organizationId = activeOrganization.value?.id;
    if (!organizationId) {
      members.value = [];
      return;
    }
    if (!client) return;
    membersRead.value = 'pending';
    const read = await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.listMembers({
        query: { organizationId },
      });
      throwOnApiError(apiError);
      // A read that answers after a switch belongs to the previous Organization.
      if (activeOrganization.value?.id !== organizationId) return true;
      members.value = data?.members ?? [];
      return true;
    });
    if (activeOrganization.value?.id === organizationId) {
      membersRead.value = read ? 'loaded' : 'failed';
    }
  }

  /**
   * The pending Invitations of the active Organization. Code Zero invites through Better
   * Enrollment: the server does not serve the organization plugin's invitation endpoints. The
   * server refuses a `member` this read, so only ask for an owner or admin.
   */
  async function refreshInvitations() {
    const organizationId = activeOrganization.value?.id;
    if (!organizationId) {
      invitations.value = [];
      return;
    }
    invitationsFailed.value = false;
    const read = await run(async (authClient) => {
      const { data, error: apiError } = await authClient.invite.list({
        query: {
          organizationId,
          kind: 'org-join',
          type: 'private',
          status: 'pending',
          limit: 100,
        },
      });
      throwOnApiError(apiError);
      if (activeOrganization.value?.id !== organizationId) return true;
      invitations.value = parsePendingInvitations(data?.invites);
      return true;
    });
    if (!read && activeOrganization.value?.id === organizationId) invitationsFailed.value = true;
  }

  async function refreshActiveMember() {
    const organizationId = activeOrganization.value?.id;
    if (!organizationId) {
      activeMember.value = null;
      return;
    }
    if (!client) return;
    activeMemberFailed.value = false;
    const read = await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.getActiveMember();
      throwOnApiError(apiError);
      // A read that answers after a switch names the role in the previous Organization.
      if (activeOrganization.value?.id !== organizationId) return true;
      activeMember.value = data ? { id: data.id, role: data.role } : null;
      return true;
    });
    if (!read && activeOrganization.value?.id === organizationId) activeMemberFailed.value = true;
  }

  /** False when the server did not switch; the previous Organization then stays active. */
  async function setActive(organizationId: string): Promise<boolean> {
    const previous = activeOrganization.value?.id;
    // Only a switch away from an Organization drops the Members and the role: the first
    // activation of a session holds none.
    const switching = previous !== undefined && previous !== organizationId;
    const switched = await run(async (authClient) => {
      const { data, error: apiError } = await authClient.organization.setActive({ organizationId });
      throwOnApiError(apiError);
      activeOrganization.value = data ?? null;
      organizationsRead.value = 'loaded';
      // In the same tick as the assignment: a watcher of the active Organization runs before this
      // function resumes, and must not read the previous Organization's role or rows.
      if (switching) {
        members.value = [];
        membersRead.value = 'pending';
        invitations.value = [];
        invitationsFailed.value = false;
        activeMember.value = null;
        activeMemberFailed.value = false;
      }
      return true;
    });
    // Nothing changed, and reading the Members again would clear the error that says so.
    if (!switched) return false;
    // The first activation resets too: the reads before it ran in no Organization, and the empty
    // overview they answered is not this Organization's.
    // `resetQueries` rather than `invalidateQueries`: invalidation keeps the previous
    // Organization's rows on screen until the refetch answers, and the stream re-scopes only on
    // its next push. A reset drops them at once.
    // The settings read stays. A page starts it for the new Organization before this line runs,
    // and a reset would cancel it with nothing to ask again. Its key names the Organization and
    // no answered read is served from the cache, so it holds no previous row to drop.
    const reset =
      previous !== organizationId
        ? queryClient.resetQueries({ predicate: (query) => query.queryKey[0] !== 'settings' })
        : undefined;
    // Together: a slow or failing query must not hold back the Members and the role.
    await Promise.all([reset, refreshMembers(), refreshActiveMember()]);
    return true;
  }

  async function update(input: { name: string; slug: string }): Promise<OrganizationUpdate> {
    const organizationId = activeOrganization.value?.id;
    if (!organizationId) return { _tag: 'Failed' };
    const result = await run(async (authClient): Promise<OrganizationUpdate> => {
      const { error: apiError } = await authClient.organization.update({
        data: input,
        organizationId,
      });
      if (apiError?.code === 'ORGANIZATION_SLUG_ALREADY_TAKEN') return { _tag: 'SlugTaken' };
      throwOnApiError(apiError);
      return { _tag: 'Saved' };
    });
    if (result?._tag !== 'Saved') return result ?? { _tag: 'Failed' };
    await refreshList();
    // The Member may have switched while the save ran: the saved one must not come back.
    if (activeOrganization.value?.id === organizationId) {
      activeOrganization.value =
        organizations.value.find((entry) => entry.id === organizationId) ??
        activeOrganization.value;
    }
    return result;
  }

  /** The server decides who may grant which role; a refusal shows as the shared error. */
  async function updateMemberRole(memberId: string, role: OrganizationRole) {
    const organizationId = activeOrganization.value?.id;
    if (!organizationId) return;
    const updated = await run(async (authClient) => {
      const { error: apiError } = await authClient.organization.updateMemberRole({
        memberId,
        role,
        organizationId,
      });
      throwOnApiError(apiError);
      return true;
    });
    // The changed Member can be the signed-in one, who then loses what the old role granted.
    if (updated) await Promise.all([refreshMembers(), refreshActiveMember()]);
  }

  async function cancelInvitation(inviteId: string) {
    const cancelled = await run(async (authClient) => {
      const { error: apiError } = await authClient.invite.revoke({ inviteId });
      throwOnApiError(apiError);
      return true;
    });
    // A refusal can mean the row is gone, such as an accepted Invitation, so read again either way.
    await refreshInvitations();
    // The read starts by clearing the error, and the refusal still needs saying.
    if (!cancelled) error.value = GENERIC_ERROR;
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
    const invited = await run(async (authClient) => {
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
    if (invited) await refreshInvitations();
    return invited;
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
    organizationsRead,
    activeOrganization,
    members,
    membersRead,
    invitations,
    invitationsFailed,
    activeMember,
    activeMemberFailed,
    pending,
    error,
    refresh,
    refreshMembers,
    refreshInvitations,
    refreshActiveMember,
    setActive,
    update,
    updateMemberRole,
    cancelInvitation,
    inviteMember,
    removeMember,
  };
}
