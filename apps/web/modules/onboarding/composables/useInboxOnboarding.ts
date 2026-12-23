import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue';

import { useActiveMember } from '../../organizations/composables/useActiveMember.js';
import {
  useChosenRepositories,
  useInstallations,
} from '../../repositories/composables/useChosenRepositories.js';
import { onboarding, type Onboarding } from '../utils/steps.js';

/** What the Inbox shows in place of the strip while the Organization has no Task. */
export type InboxOnboarding =
  | { readonly _tag: 'None' }
  | { readonly _tag: 'Pending' }
  | { readonly _tag: 'Failed'; readonly retry: () => void }
  | {
      readonly _tag: 'Shown';
      readonly state: Exclude<Onboarding, { _tag: 'Hidden' }>;
      /** Installations exist and every one is suspended. */
      readonly suspended: boolean;
    };

/**
 * Read what the checklist derives from. Nothing shows until the Tasks answered, and the
 * Installations and repositories are read only for an Organization with no Task.
 */
export function useInboxOnboarding(input: {
  /** How many Tasks the overview holds, or `undefined` until it answered. */
  tasks: MaybeRefOrGetter<number | undefined>;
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
    if (tasks !== 0) return { _tag: 'None' };
    const serviceOn = toValue(input.serviceOn);
    const manages = member.value.manages;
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
    if (toValue(input.organizationId) === undefined) return { _tag: 'None' };

    const all = installations.data.value;
    const repositories = chosen.data.value;
    if (all === undefined || repositories === undefined) {
      return installations.isError.value || chosen.isError.value
        ? { _tag: 'Failed', retry }
        : { _tag: 'Pending' };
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
