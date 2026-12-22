<template>
  <section>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="m-0 text-sm text-ink font-650">
        {{ $t('organizations.section.installations') }}
      </h2>
      <CzButton
        variant="primary"
        class="max-md:h-11"
        :loading="starting"
        :disabled="!manages"
        :aria-describedby="installNote"
        @click="install"
      >
        {{ $t('organizations.installations.install') }}
      </CzButton>
    </div>

    <!-- The reasons stay on screen: the disabled controls point at them. -->
    <div v-if="!roleKnown" :id="roleNoteId">
      <OrganizationsRoleStatus />
    </div>
    <p v-if="isMember" :id="installNoteId" class="m-0 mt-2 text-xs text-muted">
      {{ $t('organizations.installations.installReason') }}
    </p>
    <p v-if="isMember && rows.length > 0" :id="chooseNoteId" class="m-0 mt-1 text-xs text-muted">
      {{ $t('organizations.installations.chooseReason') }}
    </p>
    <p v-if="manages && hasSuspended" :id="suspendedNoteId" class="m-0 mt-2 text-xs text-muted">
      {{ $t('organizations.installations.suspendedReason') }}
    </p>

    <p v-if="startError" class="m-0 mt-2 text-xs text-danger" role="alert">
      {{ START_ERROR_MESSAGES[startError]() }}
    </p>
    <p v-else-if="added !== null" class="m-0 mt-2 text-xs text-muted" role="status">
      {{ $t('organizations.repositories.added', { n: added }, added) }}
    </p>

    <AppListStatus
      :pending="pending"
      :failed="failed"
      :pending-label="$t('organizations.installations.loading')"
      :failed-label="$t('organizations.installations.errors.loadFailed')"
      @retry="reload"
    />

    <CzEmptyState
      v-if="!pending && !failed && rows.length === 0"
      :title="$t('organizations.installations.emptyTitle')"
      :body="$t('organizations.installations.emptyBody')"
    />

    <template v-else-if="!pending && !failed">
      <!-- A phone has no room for four columns: one block per Installation. -->
      <ul
        :aria-label="$t('organizations.section.installations')"
        class="m-0 mt-3 list-none p-0 md:hidden"
      >
        <li v-for="row in rows" :key="row.id" class="border-b border-line py-2 text-xs">
          <div class="flex min-h-11 items-center gap-2">
            <span class="min-w-0 flex-1 truncate font-mono text-ink font-650">
              {{ row.accountLogin }}
            </span>
            <span class="shrink-0" :class="row.suspended ? 'text-danger' : 'text-ok'">
              {{ statusLabel(row) }}
            </span>
          </div>
          <OrganizationsInstallationRepositories
            v-if="roleKnown"
            :organization-id="organizationId"
            :installation="row"
            :manages="manages"
            :chosen="chosen.data.value ?? []"
          />
          <CzButton
            class="mt-1 max-md:h-11"
            :disabled="!manages || row.suspended"
            :aria-describedby="chooseNote(row)"
            @click="choose(row)"
          >
            {{ $t('organizations.repositories.choose') }}
            <span class="sr-only">{{ ` ${row.accountLogin}` }}</span>
          </CzButton>
        </li>
      </ul>

      <div class="mt-3 overflow-x-auto max-md:hidden">
        <CzDataTable
          :columns="columns"
          :rows="rows"
          :row-key="rowKey"
          :label="$t('organizations.section.installations')"
        >
          <template #account="{ row }">
            <span class="font-mono font-650">{{ row.accountLogin }}</span>
          </template>
          <template #status="{ row }">
            <span :class="row.suspended ? 'text-danger' : 'text-ok'">{{ statusLabel(row) }}</span>
          </template>
          <template #repositories="{ row }">
            <OrganizationsInstallationRepositories
              v-if="roleKnown"
              :organization-id="organizationId"
              :installation="row"
              :manages="manages"
              :chosen="chosen.data.value ?? []"
            />
          </template>
          <template #actions="{ row }">
            <CzButton
              :disabled="!manages || row.suspended"
              :aria-describedby="chooseNote(row)"
              @click="choose(row)"
            >
              {{ $t('organizations.repositories.choose') }}
              <span class="sr-only">{{ ` ${row.accountLogin}` }}</span>
            </CzButton>
          </template>
        </CzDataTable>
      </div>
    </template>

    <RepositoriesChooser
      v-if="chooserTarget !== undefined"
      v-model:open="chooserOpen"
      :organization-id="organizationId"
      :installation-id="chooserTarget"
      @chosen="added = $event"
    />
  </section>
</template>

<script setup lang="ts">
import type { InstallationView } from '@code-zero/api';
import { useEventListener } from '@vueuse/core';
import { navigateTo } from 'nuxt/app';
import { computed, onBeforeUnmount, ref, useId } from 'vue';

import {
  useChosenRepositories,
  useInstallations,
  useRepositoriesClient,
} from '../../repositories/composables/useChosenRepositories';
import { repositoryErrorKey } from '../../repositories/utils/errors';
import { useActiveMember } from '../composables/useActiveMember';
import { useOrganizations } from '../composables/useOrganizations';

// The page keys this component by the Organization, so no state outlives a switch.
const { organizationId } = defineProps<{ organizationId: string }>();

const { t } = useI18n();
const client = useRepositoriesClient();
const member = useActiveMember();
const { activeOrganization } = useOrganizations();
const installNoteId = useId();
const chooseNoteId = useId();
const suspendedNoteId = useId();
const roleNoteId = useId();

const roleKnown = computed(() => member.value.role !== null);
const manages = computed(() => member.value.manages);
const isMember = computed(() => roleKnown.value && !manages.value);

const installations = useInstallations(() => organizationId);
const rows = computed(() => installations.data.value ?? []);
const hasSuspended = computed(() => rows.value.some((row) => row.suspended));
// A manager's lists come from GitHub, except on a suspended Installation.
const needsChosen = computed(() => isMember.value || (roleKnown.value && hasSuspended.value));
const chosen = useChosenRepositories(() => organizationId, needsChosen);

const pending = computed(
  () => installations.isPending.value || (needsChosen.value && chosen.isPending.value),
);
const failed = computed(
  () =>
    (installations.isError.value && installations.data.value === undefined) ||
    (needsChosen.value && chosen.isError.value && chosen.data.value === undefined),
);

function reload(): void {
  if (installations.isError.value) void installations.refetch();
  if (chosen.isError.value) void chosen.refetch();
}

const columns = computed(() => [
  { key: 'account', label: t('organizations.installations.columns.account') },
  { key: 'status', label: t('organizations.installations.columns.status') },
  { key: 'repositories', label: t('organizations.installations.columns.repositories') },
  {
    key: 'actions',
    label: t('organizations.installations.columns.actions'),
    align: 'end' as const,
  },
]);
const rowKey = (row: InstallationView): string => row.id;

function statusLabel(row: InstallationView): string {
  return row.suspended
    ? t('organizations.repositories.installation.suspended')
    : t('organizations.repositories.installation.active');
}

/** The id of the text that says why the install button is disabled. */
const installNote = computed(() => {
  if (!roleKnown.value) return roleNoteId;
  return isMember.value ? installNoteId : undefined;
});

/** The id of the text that says why `Choose repositories` of a row is disabled. */
function chooseNote(row: InstallationView): string | undefined {
  if (!roleKnown.value) return roleNoteId;
  if (isMember.value) return chooseNoteId;
  return manages.value && row.suspended ? suspendedNoteId : undefined;
}

const chooserTarget = ref<string>();
const chooserOpen = ref(false);
const added = ref<number | null>(null);

function choose(row: InstallationView): void {
  added.value = null;
  chooserTarget.value = row.id;
  chooserOpen.value = true;
}

// Literal `t()` calls: `i18n:report` sees a key only there.
const START_ERROR_MESSAGES = {
  forbidden: () => t('organizations.repositories.errors.forbidden'),
  generic: () => t('organizations.installations.errors.start'),
};

const starting = ref(false);
const startError = ref<keyof typeof START_ERROR_MESSAGES | null>(null);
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
  startError.value = null;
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
    startError.value = repositoryErrorKey(outcome.error) === 'forbidden' ? 'forbidden' : 'generic';
    return;
  }
  await navigateTo(outcome.url, { external: true });
}
</script>
