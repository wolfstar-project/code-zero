<template>
  <!-- Mounted for a manager only: a Member neither sees the dialog nor triggers a read. -->
  <CzDialog
    v-if="manages"
    v-model:open="open"
    :title="$t('organizations.repositories.chooser.title')"
    :description="$t('organizations.repositories.chooser.body')"
    :close-label="$t('organizations.repositories.chooser.close')"
    @close-auto-focus="emit('closeAutoFocus', $event)"
  >
    <template #default="{ close }">
      <div v-if="choices.length > 1 && installationId === undefined" class="flex flex-col gap-1">
        <label :for="selectId" class="text-xs font-650">
          {{ $t('organizations.repositories.chooser.installation') }}
        </label>
        <CzSelect :id="selectId" v-model="picked" :options="choices" />
      </div>

      <p v-if="noInstallation" class="m-0 text-xs text-muted">
        {{ $t('organizations.repositories.chooser.noInstallation') }}
      </p>
      <p v-else-if="loadErrorKey" class="m-0 text-xs text-danger" role="alert">
        {{ ERROR_MESSAGES[loadErrorKey]() }}
      </p>
      <p v-else-if="loading" class="m-0 text-xs text-muted" role="status">
        {{ $t('organizations.repositories.chooser.loading') }}
      </p>
      <p v-else-if="rows.length === 0" class="m-0 text-xs text-muted">
        {{ $t('organizations.repositories.chooser.none') }}
      </p>
      <ul v-else class="m-0 max-h-80 list-none overflow-y-auto p-0">
        <li
          v-for="row in rows"
          :key="row.externalId"
          class="min-h-11 flex items-center gap-3 border-t border-line first:border-t-0"
        >
          <CzCheckbox
            :id="`${checkboxPrefix}-${row.externalId}`"
            :model-value="row.chosen || ticked.includes(row.externalId)"
            :disabled="row.chosen"
            @update:model-value="tick(row.externalId, $event)"
          />
          <label
            :for="`${checkboxPrefix}-${row.externalId}`"
            class="min-w-0 flex-1 truncate font-mono text-xs"
          >
            {{ row.owner }}/{{ row.name }}
          </label>
          <span class="shrink-0 text-3xs text-muted">{{ row.note }}</span>
        </li>
      </ul>

      <p v-if="saveErrorKey" class="m-0 text-xs text-danger" role="alert">
        {{ ERROR_MESSAGES[saveErrorKey]() }}
      </p>

      <div class="flex flex-wrap items-center justify-end gap-2">
        <p v-if="ticked.length === 0" :id="hintId" class="m-0 me-auto text-3xs text-muted">
          {{ $t('organizations.repositories.chooser.tickHint') }}
        </p>
        <CzButton class="max-md:h-11" @click="close">
          {{ $t('organizations.repositories.chooser.cancel') }}
        </CzButton>
        <CzButton
          data-save
          variant="primary"
          class="max-md:h-11"
          :loading="saving"
          :disabled="ticked.length === 0"
          :aria-describedby="ticked.length === 0 ? hintId : undefined"
          @click="save"
        >
          {{
            saving
              ? $t('organizations.repositories.chooser.saving')
              : $t('organizations.repositories.chooser.save')
          }}
        </CzButton>
      </div>
    </template>
  </CzDialog>
</template>

<script setup lang="ts">
import type { VisibleRepository } from '@code-zero/api';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, ref, useId, watch } from 'vue';

import { useActiveMember } from '../../organizations/composables/useActiveMember';
import {
  chosenRepositoriesKey,
  useChosenRepositories,
  useInstallations,
  useRepositoriesClient,
} from '../composables/useChosenRepositories';
import { repositoryErrorKey, type RepositoryErrorKey } from '../utils/errors';

const { organizationId, installationId } = defineProps<{
  organizationId: string;
  /** The Installation to list. Without it, the first active one, or the one the Member picks. */
  installationId?: string;
}>();

const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{
  /** The repositories were saved: how many were new. */
  chosen: [count: number];
  /** The dialog is about to give the focus back. */
  closeAutoFocus: [event: Event];
}>();

const { t } = useI18n();
// Literal `t()` calls: `i18n:report` sees a key only there.
const ERROR_MESSAGES = {
  unreachable: () => t('organizations.repositories.errors.unreachable'),
  forbidden: () => t('organizations.repositories.errors.forbidden'),
  generic: () => t('organizations.repositories.errors.generic'),
} satisfies Record<RepositoryErrorKey, () => string>;
const client = useRepositoriesClient();
const queryClient = useQueryClient();
const member = useActiveMember();

const selectId = useId();
const checkboxPrefix = useId();
const hintId = useId();

/** Only a manager reads anything, and only while the dialog is open. */
const manages = computed(() => member.value.manages);
const active = computed(() => open.value && manages.value);

const installations = useInstallations(
  () => organizationId,
  () => active.value && installationId === undefined,
);

const usable = computed(() => (installations.data.value ?? []).filter((item) => !item.suspended));
const choices = computed(() =>
  usable.value.map((item) => ({ value: item.id, label: item.accountLogin })),
);
const picked = ref<string>();
const installation = computed(
  () => installationId ?? picked.value ?? usable.value.at(0)?.id ?? undefined,
);
const noInstallation = computed(
  () => installationId === undefined && installations.isSuccess.value && usable.value.length === 0,
);

const visible = useQuery({
  queryKey: computed(() => ['installations', 'repositories', organizationId, installation.value]),
  queryFn: () =>
    client.installations.repositories({
      organizationId,
      installationId: installation.value ?? '',
    }),
  enabled: computed(() => active.value && installation.value !== undefined),
  retry: false,
});
const chosen = useChosenRepositories(() => organizationId, active);

const loading = computed(() =>
  installations.isPending.value && installationId === undefined
    ? true
    : visible.isPending.value || chosen.isPending.value,
);
const loadErrorKey = computed<RepositoryErrorKey | null>(() => {
  const failed = installations.error.value ?? visible.error.value ?? chosen.error.value;
  return failed === null || failed === undefined ? null : repositoryErrorKey(failed);
});

/** A repository is chosen when the Installation and the lowercase `owner/name` agree. */
function chosenKey(owner: string, name: string, forInstallation: string | undefined): string {
  return `${forInstallation ?? ''}/${owner}/${name}`.toLowerCase();
}
const chosenKeys = computed(
  () =>
    new Set(
      (chosen.data.value ?? []).map((item) =>
        chosenKey(item.owner, item.name, item.installationId),
      ),
    ),
);

/** The marks beside a repository: already chosen, private, archived. */
function noteFor(item: VisibleRepository, isChosen: boolean): string {
  return [
    isChosen ? t('organizations.repositories.chooser.chosen') : null,
    item.private ? t('organizations.repositories.chooser.private') : null,
    item.archived ? t('organizations.repositories.chooser.archived') : null,
  ]
    .filter((note) => note !== null)
    .join(', ');
}

const rows = computed(() =>
  (visible.data.value ?? []).map((item) => {
    const isChosen = chosenKeys.value.has(chosenKey(item.owner, item.name, installation.value));
    return {
      externalId: item.externalId,
      owner: item.owner,
      name: item.name,
      chosen: isChosen,
      note: noteFor(item, isChosen),
    };
  }),
);

const ticked = ref<string[]>([]);

function tick(externalId: string, value: boolean | 'indeterminate'): void {
  ticked.value =
    value === true
      ? [...ticked.value.filter((id) => id !== externalId), externalId]
      : ticked.value.filter((id) => id !== externalId);
}

// Another Installation lists other repositories: ticks of the old list mean nothing there.
watch(installation, () => {
  ticked.value = [];
});

const saving = ref(false);
const saveErrorKey = ref<RepositoryErrorKey | null>(null);

watch(open, (isOpen) => {
  if (isOpen) return;
  ticked.value = [];
  saveErrorKey.value = null;
});

async function save(): Promise<void> {
  const target = installation.value;
  if (target === undefined || ticked.value.length === 0) return;
  const repositories = ticked.value.map((externalId) => ({
    externalId,
    mode: 'observe' as const,
  }));
  saving.value = true;
  saveErrorKey.value = null;
  const outcome = await client.organizationRepositories
    .select({ organizationId, installationId: target, repositories })
    .then(
      () => ({ _tag: 'Saved' }) as const,
      (error: unknown) => ({ _tag: 'Refused', error }) as const,
    );
  saving.value = false;
  if (outcome._tag === 'Refused') {
    saveErrorKey.value = repositoryErrorKey(outcome.error);
    return;
  }
  await queryClient.invalidateQueries({ queryKey: chosenRepositoriesKey(organizationId) });
  emit('chosen', repositories.length);
  open.value = false;
}
</script>
