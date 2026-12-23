<template>
  <AppNavbar :title="$t('organizations.repositories.title')">
    <AppLiveIndicator :state="live" />
    <CzButton
      v-if="serviceOn && organizationId !== undefined"
      class="max-sm:h-11 max-sm:w-11 max-sm:px-0"
      :disabled="!manages"
      :aria-describedby="manages ? undefined : MANAGER_NOTE_ID"
      @click="chooserOpen = true"
    >
      <Icon aria-hidden="true" class="h-3.5 w-3.5 max-sm:h-4 max-sm:w-4" name="lucide:plus" />
      <span class="max-sm:sr-only">{{ $t('organizations.repositories.choose') }}</span>
    </CzButton>
  </AppNavbar>

  <div class="flex flex-col gap-4 p-4 sm:gap-6 sm:p-6">
    <CzEmptyState
      v-if="!serviceOn"
      :title="$t('organizations.repositories.empty.noServiceTitle')"
      :body="$t('organizations.repositories.empty.noServiceBody')"
    >
      <template #action>
        <CzButton class="max-md:h-11" :to="SETUP_GUIDE_URL">
          {{ $t('organizations.repositories.empty.docs') }}
        </CzButton>
      </template>
    </CzEmptyState>

    <OrganizationsReadStatus v-else-if="organizationId === undefined">
      <CzEmptyState
        :title="$t('organizations.repositories.empty.noOrganizationTitle')"
        :body="$t('organizations.repositories.empty.noOrganizationBody')"
      />
    </OrganizationsReadStatus>

    <template v-else>
      <!-- The reason stays on screen: the disabled controls point at it. -->
      <p v-if="!manages" :id="MANAGER_NOTE_ID" class="m-0 text-xs text-muted">
        {{ $t('organizations.repositories.managerOnly') }}
      </p>

      <AppListStatus
        :pending="chosen.isPending.value"
        :failed="loadFailed"
        :pending-label="$t('organizations.repositories.loading')"
        :failed-label="$t('organizations.repositories.errors.loadFailed')"
        @retry="reload"
      />

      <p v-if="actionErrorKey" class="m-0 text-xs text-danger" role="alert">
        {{ $t(ERROR_MESSAGE_KEYS[actionErrorKey]) }}
      </p>
      <p v-else-if="notice" class="m-0 text-xs text-muted" role="status">{{ notice }}</p>

      <RepositoriesTable
        v-if="rows.length > 0"
        :rows="rows"
        :manages="manages"
        :pending="pendingMode"
        :described-by="MANAGER_NOTE_ID"
        @mode="changeMode"
        @remove="removing = $event"
      />

      <CzEmptyState
        v-else-if="chosen.isSuccess.value"
        :title="$t('organizations.repositories.empty.noRepositoryTitle')"
        :body="emptyBody"
      >
        <template #action>
          <CzButton v-if="emptyAction === 'checklist'" class="max-md:h-11" to="/">
            {{ $t('organizations.repositories.empty.checklist') }}
          </CzButton>
          <CzButton
            v-else-if="emptyAction === 'choose'"
            class="max-md:h-11"
            data-empty-choose
            @click="chooserOpen = true"
          >
            {{ $t('organizations.repositories.choose') }}
          </CzButton>
          <CzButton v-else class="max-md:h-11" to="/organization/installations">
            {{ $t('organizations.repositories.empty.installations') }}
          </CzButton>
        </template>
      </CzEmptyState>
    </template>
  </div>

  <RepositoriesChooser
    v-if="serviceOn && organizationId !== undefined"
    v-model:open="chooserOpen"
    :organization-id="organizationId"
    @chosen="onChosen"
  />

  <CzDialog
    :open="removing !== null"
    :title="$t('organizations.repositories.removeDialog.title', { name: removing?.name ?? '' })"
    :description="$t('organizations.repositories.removeDialog.body')"
    :close-label="$t('organizations.repositories.removeDialog.close')"
    @update:open="(next) => !next && closeRemove()"
  >
    <template #default="{ close }">
      <p v-if="removeErrorKey" class="m-0 text-xs text-danger" role="alert">
        {{ $t(ERROR_MESSAGE_KEYS[removeErrorKey]) }}
      </p>
      <div class="flex justify-end gap-2">
        <CzButton class="max-md:h-11" @click="close">
          {{ $t('organizations.repositories.removeDialog.cancel') }}
        </CzButton>
        <CzButton
          variant="danger"
          class="max-md:h-11"
          data-confirm-remove
          :loading="removePending"
          @click="confirmRemove"
        >
          {{ $t('organizations.repositories.removeDialog.confirm') }}
        </CzButton>
      </div>
    </template>
  </CzDialog>
</template>

<script setup lang="ts">
import { useQueryClient } from '@tanstack/vue-query';
import { useNow } from '@vueuse/core';
import { computed, ref } from 'vue';
import { repositoryErrorKey, type RepositoryErrorKey } from '~~/modules/repositories/utils/errors';
import { repositoryRows, type RepositoryRow } from '~~/modules/repositories/utils/rows';
import { SETUP_GUIDE_URL } from '~~/modules/repositories/utils/setup-guide';

/** The id of the visible text that says why the controls are disabled. */
const MANAGER_NOTE_ID = 'repositories-manager-only';
// Spelled out rather than interpolated, so `i18n:report` can verify the keys exist.
const ERROR_MESSAGE_KEYS: Readonly<Record<RepositoryErrorKey, string>> = {
  unreachable: 'organizations.repositories.errors.unreachable',
  forbidden: 'organizations.repositories.errors.forbidden',
  generic: 'organizations.repositories.errors.generic',
};

const { t } = useI18n();
const capabilities = await useAuthCapabilities();
const { activeOrganization } = useOrganizations();
const member = useActiveMember();
const client = useRepositoriesClient();
const queryClient = useQueryClient();
const { overview, live } = useDashboardOverview();

/** Installations need an Organization to belong to, so both capabilities must be on. */
const serviceOn = computed(
  () => capabilities.value.installations && capabilities.value.organizations,
);
const organizationId = computed(() => (serviceOn.value ? activeOrganization.value?.id : undefined));
const manages = computed(() => member.value.manages);

const chosen = useChosenRepositories(organizationId);
const installations = useInstallations(organizationId);

// "Tasks this week" counts the Tasks of `dashboard.overview`. The overview is not capped: it holds
// every Task the session may read (`scopedOverview` filters, never slices), so the count is exact.
const now = useNow({ interval: 60_000 });
const rows = computed(() =>
  repositoryRows({
    repositories: chosen.data.value ?? [],
    installations: installations.data.value ?? [],
    tasks: overview.value.tasks,
    now: now.value,
  }),
);
/**
 * Where an empty list leads. The Inbox shows the checklist only while the Organization has no
 * Task; after that, the reader chooses here, or looks at the Installations.
 */
const emptyAction = computed<'checklist' | 'choose' | 'installations'>(() => {
  if (!overview.value.tasks.some((task) => task.organizationId === organizationId.value)) {
    return 'checklist';
  }
  const active = installations.data.value?.some((item) => !item.suspended);
  return manages.value && active ? 'choose' : 'installations';
});
// Literal `t()` calls: `i18n:report` sees a key only there.
const emptyBody = computed(() => {
  if (emptyAction.value === 'checklist') {
    return t('organizations.repositories.empty.noRepositoryBody');
  }
  return emptyAction.value === 'choose'
    ? t('organizations.repositories.empty.chooseBody')
    : t('organizations.repositories.empty.installationsBody');
});
const loadFailed = computed(
  () =>
    (chosen.isError.value && chosen.data.value === undefined) ||
    (installations.isError.value && installations.data.value === undefined),
);

/** Reads again whatever failed; a list that loaded keeps its rows. */
function reload(): void {
  if (chosen.isError.value) void chosen.refetch();
  if (installations.isError.value) void installations.refetch();
}

const chooserOpen = ref(false);
const notice = ref<string | null>(null);
const actionErrorKey = ref<RepositoryErrorKey | null>(null);

function onChosen(count: number): void {
  actionErrorKey.value = null;
  notice.value = t('organizations.repositories.added', { n: count }, count);
}

/** The Mode asked for on each row whose call is in flight, by repository id. */
const pendingMode = ref<Readonly<Record<string, RepositoryRow['mode']>>>({});

async function changeMode(row: RepositoryRow, mode: RepositoryRow['mode']): Promise<void> {
  const id = organizationId.value;
  if (id === undefined) return;
  pendingMode.value = { ...pendingMode.value, [row.id]: mode };
  actionErrorKey.value = null;
  notice.value = null;
  const outcome = await client.organizationRepositories
    .setMode({ organizationId: id, id: row.id, mode })
    .then(
      () => ({ _tag: 'Saved' }) as const,
      (error: unknown) => ({ _tag: 'Refused', error }) as const,
    );
  if (outcome._tag === 'Saved') {
    await queryClient.invalidateQueries({ queryKey: chosenRepositoriesKey(id) });
    notice.value = t('organizations.repositories.modeSaved', { name: row.name, mode });
  } else {
    actionErrorKey.value = repositoryErrorKey(outcome.error);
  }
  pendingMode.value = Object.fromEntries(
    Object.entries(pendingMode.value).filter(([pendingId]) => pendingId !== row.id),
  );
}

const removing = ref<RepositoryRow | null>(null);
const removePending = ref(false);
const removeErrorKey = ref<RepositoryErrorKey | null>(null);

function closeRemove(): void {
  removing.value = null;
  removeErrorKey.value = null;
}

async function confirmRemove(): Promise<void> {
  const id = organizationId.value;
  const row = removing.value;
  if (id === undefined || row === null) return;
  removePending.value = true;
  removeErrorKey.value = null;
  const outcome = await client.organizationRepositories
    .remove({ organizationId: id, id: row.id })
    .then(
      () => ({ _tag: 'Removed' }) as const,
      (error: unknown) => ({ _tag: 'Refused', error }) as const,
    );
  removePending.value = false;
  if (outcome._tag === 'Refused') {
    removeErrorKey.value = repositoryErrorKey(outcome.error);
    return;
  }
  await queryClient.invalidateQueries({ queryKey: chosenRepositoriesKey(id) });
  notice.value = null;
  closeRemove();
}

useHead({ title: () => `${t('organizations.repositories.title')} · Code Zero` });
</script>
