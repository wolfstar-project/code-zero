<template>
  <p v-if="!live && chosenNames.length === 0" class="m-0 py-2 text-muted">
    {{ $t('organizations.installations.noneChosen') }}
  </p>
  <div v-else class="py-0.5">
    <CzButton
      variant="ghost"
      class="max-md:h-11 !px-0"
      :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      @click="open = !open"
    >
      <Icon
        aria-hidden="true"
        class="h-3.5 w-3.5"
        :name="open ? 'lucide:chevron-down' : 'lucide:chevron-right'"
      />
      {{ toggleLabel }}
      <!-- Each row has this button: the account tells them apart in a list of buttons. -->
      <span class="sr-only">{{ ` ${installation.accountLogin}` }}</span>
    </CzButton>

    <div v-if="open" :id="listId" class="pb-1">
      <!-- Names that loaded stay; a later failed read says nothing over them. -->
      <AppListStatus
        v-if="live"
        :pending="granted.isFetching.value && granted.data.value === undefined"
        :failed="
          granted.isError.value && !granted.isFetching.value && granted.data.value === undefined
        "
        :pending-label="$t('organizations.repositories.loading')"
        :failed-label="failedLabel"
        @retry="granted.refetch()"
      />
      <p v-if="live && granted.data.value?.length === 0" class="m-0 text-muted">
        {{ $t('organizations.repositories.chooser.none') }}
      </p>
      <ul v-if="names.length > 0" class="m-0 max-h-80 list-none overflow-y-auto p-0">
        <li v-for="name in names" :key="name" class="break-all py-0.5 font-mono whitespace-normal">
          {{ name }}
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { InstallationView, SelectedRepositoryView } from '@code-zero/api';
import { useQuery } from '@tanstack/vue-query';
import { computed, ref, useId } from 'vue';

import { useRepositoriesClient } from '../../repositories/composables/useChosenRepositories';
import { repositoryErrorKey, type RepositoryErrorKey } from '../../repositories/utils/errors';

const { organizationId, installation, manages, chosen } = defineProps<{
  organizationId: string;
  installation: InstallationView;
  /**
   * An owner or admin sees what the Installation grants. A `member`, and anyone on a suspended
   * Installation, which grants nothing, sees what was chosen.
   */
  manages: boolean;
  /** The chosen repositories of the whole Organization. */
  chosen: readonly SelectedRepositoryView[];
}>();

const { t } = useI18n();
const client = useRepositoriesClient();
const listId = useId();
const open = ref(false);
/** The list is what GitHub grants now, not what was chosen. */
const live = computed(() => manages && !installation.suspended);

// The chooser's key, so what either one loaded serves the other.
const granted = useQuery({
  queryKey: computed(() => ['installations', 'repositories', organizationId, installation.id]),
  queryFn: () =>
    client.installations.repositories({ organizationId, installationId: installation.id }),
  enabled: computed(() => live.value && open.value),
  retry: false,
});

const chosenNames = computed(() =>
  chosen
    .filter((repository) => repository.installationId === installation.id)
    .map((repository) => `${repository.owner}/${repository.name}`),
);
const names = computed(() =>
  live.value
    ? (granted.data.value ?? []).map((repository) => `${repository.owner}/${repository.name}`)
    : chosenNames.value,
);

// The granted count is known only after GitHub answers.
const toggleLabel = computed(() => {
  if (!live.value) {
    const count = chosenNames.value.length;
    return t('organizations.installations.chosenCount', { n: count }, count);
  }
  const count = granted.data.value?.length;
  return count === undefined
    ? t('organizations.installations.show')
    : t('organizations.installations.count', { n: count }, count);
});

// Literal `t()` calls: `i18n:report` sees a key only there.
const ERROR_MESSAGES = {
  unreachable: () => t('organizations.repositories.errors.unreachable'),
  forbidden: () => t('organizations.repositories.errors.forbidden'),
  generic: () => t('organizations.repositories.errors.loadFailed'),
} satisfies Record<RepositoryErrorKey, () => string>;
const failedLabel = computed(() => ERROR_MESSAGES[repositoryErrorKey(granted.error.value)]());
</script>
