import { useEventListener } from '@vueuse/core';
import { navigateTo } from 'nuxt/app';
import { computed, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { useOrganizations } from '../../organizations/composables/useOrganizations.js';
import { repositoryErrorKey } from '../utils/errors.js';
import { useRepositoriesClient } from './useChosenRepositories.js';

/**
 * The `Install the GitHub App` button: `installations.start`, then the address it answers.
 *
 * The caller is keyed by the Organization, so no state outlives a switch.
 */
export function useInstallationStart(organizationId: string) {
  const { t } = useI18n();
  const client = useRepositoriesClient();
  const { activeOrganization } = useOrganizations();

  // Literal `t()` calls: `i18n:report` sees a key only there.
  const messages = {
    forbidden: () => t('organizations.repositories.errors.forbidden'),
    generic: () => t('organizations.installations.errors.start'),
  };

  const starting = ref(false);
  const failure = ref<keyof typeof messages | null>(null);
  let mounted = true;
  onBeforeUnmount(() => {
    mounted = false;
  });
  // Back from GitHub, the browser can restore this page from its cache with the button still busy.
  useEventListener('pageshow', (event: PageTransitionEvent) => {
    if (event.persisted) starting.value = false;
  });

  async function install(): Promise<void> {
    starting.value = true;
    failure.value = null;
    const outcome = await client.installations.start({ organizationId }).then(
      ({ url }) => ({ _tag: 'Started', url }) as const,
      (error: unknown) => ({ _tag: 'Refused', error }) as const,
    );
    // The answer belongs to the Organization and the page that asked for it.
    if (!mounted || activeOrganization.value?.id !== organizationId) return;
    // Only a refusal frees the button: after an address, the browser is leaving this page, and a
    // second click would start a second installation.
    if (outcome._tag === 'Refused') {
      starting.value = false;
      failure.value = repositoryErrorKey(outcome.error) === 'forbidden' ? 'forbidden' : 'generic';
      return;
    }
    await navigateTo(outcome.url, { external: true });
  }

  /** The text of a refused start, never the server's own. */
  const startError = computed(() => (failure.value === null ? null : messages[failure.value]()));

  return { starting, startError, install };
}
