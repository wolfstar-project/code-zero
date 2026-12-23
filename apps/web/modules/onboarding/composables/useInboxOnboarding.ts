import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue';

import { useActiveMember } from '../../organizations/composables/useActiveMember.js';
import type { OrganizationsRead } from '../../organizations/composables/useOrganizations.js';
import {
  useChosenRepositories,
  useInstallations,
} from '../../repositories/composables/useChosenRepositories.js';
import { onboarding, type Onboarding } from '../utils/steps.js';

/** What the Inbox shows in place of the strip while the Organization has no Task. */
export type InboxOnboarding =
  | { readonly _tag: 'None' }
  /** What is still read: the Tasks, or what the steps derive from. */
  | { readonly _tag: 'Pending'; readonly of: 'tasks' | 'setup' }
  | {
      readonly _tag: 'Failed';
      /** What did not answer: the Organizations, or what the steps derive from. */
      readonly of: 'organizations' | 'setup';
      readonly retry: () => void;
    }
  | {
      readonly _tag: 'Shown';
      readonly state: Exclude<Onboarding, { _tag: 'Hidden' }>;
      /** Installations exist and every one is suspended. */
      readonly suspended: boolean;
    };

/**
 * Read what the checklist derives from. With the installation service on, the answer is `Pending`
 * until the Organizations and the Tasks answered, so no empty state shows before the checklist.
 * The Installations and repositories are read only for an Organization with no Task.
 */
export function useInboxOnboarding(input: {
  /** How many Tasks of the Organization the overview holds, or `undefined` until it answered. */
  tasks: MaybeRefOrGetter<number | undefined>;
  /** The Tasks did not answer. */
  tasksFailed: MaybeRefOrGetter<boolean>;
  /** How the read of the Organizations went. */
  organizationsRead: MaybeRefOrGetter<OrganizationsRead>;
  retryOrganizations: () => void;
  /** The deployment has Organizations and the installation service. */
  serviceOn: MaybeRefOrGetter<boolean>;
  organizationId: MaybeRefOrGetter<string | undefined>;
}): ComputedRef<InboxOnboarding> {
  const member = useActiveMember();
  const wanted = computed(() => toValue(input.tasks) === 0 && toValue(input.serviceOn));
  const installations = useInstallations(input.organizationId, wanted);
  const chosen = useChosenRepositories(input.organizationId, wanted);

  function retry(): void {
    if (installations.isError.value) void installations.refetch();
    if (chosen.isError.value) void chosen.refetch();
  }

  return computed<InboxOnboarding>(() => {
    const tasks = toValue(input.tasks);
    const serviceOn = toValue(input.serviceOn);
    const manages = member.value.manages;
    const organizationId = toValue(input.organizationId);
    // First: with no active Organization, no count of Tasks is the Organization's.
    if (serviceOn && organizationId === undefined) {
      const read = toValue(input.organizationsRead);
      if (read === 'loaded') return { _tag: 'None' };
      return read === 'failed'
        ? { _tag: 'Failed', of: 'organizations', retry: input.retryOrganizations }
        : { _tag: 'Pending', of: 'setup' };
    }
    if (tasks !== undefined && tasks > 0) return { _tag: 'None' };
    if (tasks === undefined) {
      return serviceOn && !toValue(input.tasksFailed)
        ? { _tag: 'Pending', of: 'tasks' }
        : { _tag: 'None' };
    }
    if (!serviceOn) {
      const state = onboarding({
        installationService: false,
        installations: 0,
        repositories: 0,
        tasks,
        manages,
      });
      return state._tag === 'Hidden'
        ? { _tag: 'None' }
        : { _tag: 'Shown', state, suspended: false };
    }
    const all = installations.data.value;
    const repositories = chosen.data.value;
    if (all === undefined || repositories === undefined) {
      return installations.isError.value || chosen.isError.value
        ? { _tag: 'Failed', of: 'setup', retry }
        : { _tag: 'Pending', of: 'setup' };
    }
    // A suspended Installation runs nothing, so neither it nor its repositories count.
    const active = new Set(all.filter((item) => !item.suspended).map((item) => item.id));
    const state = onboarding({
      installationService: true,
      installations: active.size,
      repositories: repositories.filter((item) => active.has(item.installationId)).length,
      tasks,
      manages,
    });
    return state._tag === 'Hidden'
      ? { _tag: 'None' }
      : { _tag: 'Shown', state, suspended: active.size === 0 && all.length > 0 };
  });
}
