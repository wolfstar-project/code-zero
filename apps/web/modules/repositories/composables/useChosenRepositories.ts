import type { InstallationView, RpcRouter, SelectedRepositoryView } from '@code-zero/api';
import type { RouterClient } from '@orpc/server';
import { useQuery } from '@tanstack/vue-query';
import { useNuxtApp } from 'nuxt/app';
import { computed, toValue, type MaybeRefOrGetter } from 'vue';

/** The typed client. The app's Nuxt types do not cover `modules/*\/composables`, so it reads as `unknown`. */
export function useRepositoriesClient(): RouterClient<RpcRouter> {
  // oxlint-disable-next-line no-unsafe-type-assertion -- both plugins provide exactly this shape
  return useNuxtApp().$orpc as RouterClient<RpcRouter>;
}

/** The query key of an Organization's chosen repositories, so a save can invalidate it. */
export function chosenRepositoriesKey(organizationId: string | undefined): readonly unknown[] {
  return ['repositories', 'chosen', organizationId];
}

/**
 * The repositories an Organization chose, from `organizationRepositories.list`. Any Member may
 * read it. The page, the chooser and the sidebar count share the one key and so one request.
 */
export function useChosenRepositories(
  organizationId: MaybeRefOrGetter<string | undefined>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const client = useRepositoriesClient();
  return useQuery<SelectedRepositoryView[]>({
    queryKey: computed(() => chosenRepositoriesKey(toValue(organizationId))),
    queryFn: () =>
      client.organizationRepositories.list({ organizationId: toValue(organizationId) ?? '' }),
    enabled: computed(() => toValue(enabled) && toValue(organizationId) !== undefined),
    retry: false,
  });
}

/** The query key of an Organization's Installations, shared by the page and the chooser. */
export function installationsKey(organizationId: string | undefined): readonly unknown[] {
  return ['installations', 'list', organizationId];
}

/** The Organization's Installations from `installations.list`. Any Member may read them. */
export function useInstallations(
  organizationId: MaybeRefOrGetter<string | undefined>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const client = useRepositoriesClient();
  return useQuery<InstallationView[]>({
    queryKey: computed(() => installationsKey(toValue(organizationId))),
    queryFn: () => client.installations.list({ organizationId: toValue(organizationId) ?? '' }),
    enabled: computed(() => toValue(enabled) && toValue(organizationId) !== undefined),
    retry: false,
  });
}
