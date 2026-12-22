import type { RpcRouter } from '@code-zero/api';
import type { RouterClient } from '@orpc/server';
import { useQueryClient } from '@tanstack/vue-query';
import { useNuxtApp } from 'nuxt/app';

import { useOrganizations } from '../../organizations/composables/useOrganizations.js';
import type { SettingsReader } from './useSettings.js';

/**
 * `settings.get` through the query cache, so the callers that ask at the same time share one
 * request: the Organization page, for its tabs, and the Deployment page inside it.
 *
 * Nothing is served from the cache once a request has answered, so a refresh always asks again.
 * The key carries the active Organization: on the managed cloud the answer depends on it, and a
 * read made after a switch must not join one made before.
 */
export function useSettingsReader(): SettingsReader {
  // The app's Nuxt types do not cover `modules/*\/composables`, so the plugin's client reads as
  // `unknown` here; both plugins provide exactly this shape.
  // oxlint-disable-next-line no-unsafe-type-assertion -- see above
  const client = useNuxtApp().$orpc as RouterClient<RpcRouter>;
  const queryClient = useQueryClient();
  const { activeOrganization } = useOrganizations();

  return () =>
    queryClient.fetchQuery({
      queryKey: ['settings', 'get', activeOrganization.value?.id],
      queryFn: () => client.settings.get(),
      staleTime: 0,
      retry: false,
    });
}
