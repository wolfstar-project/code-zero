<template>
  <section class="panel overflow-hidden">
    <div class="section-title">
      <div class="flex items-center gap-2">
        <h2 class="m-0 whitespace-nowrap text-xs font-650">
          {{ $t('organizations.repositories.title') }}
        </h2>
        <CzCountBadge :count="rows.length" tone="neutral" />
      </div>
    </div>

    <!-- A phone has no room for six columns: one line per repository. -->
    <ul :aria-label="label" class="m-0 list-none p-0 md:hidden">
      <li
        v-for="row in rows"
        :key="row.id"
        class="min-h-11 flex items-center gap-2 border-t border-line px-3 text-xs first:border-t-0"
      >
        <span class="min-w-0 flex-1 truncate font-mono font-650" :title="row.name">
          {{ row.name }}
        </span>
        <span
          v-if="row.installation !== 'active'"
          class="shrink-0 text-3xs text-danger font-650"
          data-installation
        >
          {{ INSTALLATION_LABELS[row.installation]() }}
        </span>
        <!-- A state label takes the room of the age, so the name keeps its width. -->
        <time
          v-if="row.lastTask && row.installation === 'active'"
          class="shrink-0 font-mono text-3xs text-muted"
          :datetime="row.lastTask.updatedAt"
        >
          {{ age(row.lastTask.updatedAt) }}
        </time>
        <label :for="`${id}-p-${row.id}`" class="sr-only">
          {{ $t('organizations.repositories.modeLabel', { name: row.name }) }}
        </label>
        <div class="w-28 shrink-0">
          <CzSelect
            :id="`${id}-p-${row.id}`"
            :model-value="shownMode(row)"
            :options="MODE_OPTIONS"
            :disabled="!manages || pending?.[row.id] !== undefined"
            :described-by="manages ? undefined : describedBy"
            @update:model-value="(mode) => changeMode(row, mode)"
          />
        </div>
        <CzButton
          variant="ghost"
          class="shrink-0 max-md:h-11 max-md:w-11 max-md:px-0"
          :disabled="!manages"
          :aria-label="$t('organizations.repositories.removeLabel', { name: row.name })"
          :aria-describedby="manages ? undefined : describedBy"
          @click="$emit('remove', row)"
        >
          <Icon aria-hidden="true" class="h-4 w-4" name="lucide:trash-2" />
        </CzButton>
      </li>
    </ul>

    <div class="overflow-x-auto max-md:hidden">
      <CzDataTable :columns="columns" :rows="rows" :row-key="rowKey" :label="label">
        <template #name="{ row }">
          <span class="font-mono font-650">{{ row.name }}</span>
        </template>
        <template #mode="{ row }">
          <label :for="`${id}-d-${row.id}`" class="sr-only">
            {{ $t('organizations.repositories.modeLabel', { name: row.name }) }}
          </label>
          <div class="w-32">
            <CzSelect
              :id="`${id}-d-${row.id}`"
              :model-value="shownMode(row)"
              :options="MODE_OPTIONS"
              :disabled="!manages || pending?.[row.id] !== undefined"
              :described-by="manages ? undefined : describedBy"
              @update:model-value="(mode) => changeMode(row, mode)"
            />
          </div>
        </template>
        <template #lastTask="{ row }">
          <NuxtLink
            v-if="row.lastTask"
            class="font-mono text-3xs text-muted no-underline hover:text-ink"
            :to="`/tasks/${encodeURIComponent(row.lastTask.id)}`"
          >
            <time :datetime="row.lastTask.updatedAt">{{ age(row.lastTask.updatedAt) }}</time>
          </NuxtLink>
        </template>
        <template #week="{ row }">
          <span class="font-mono">{{ row.tasksThisWeek }}</span>
        </template>
        <template #installation="{ row }">
          <span :class="row.installation === 'active' ? 'text-ok' : 'text-danger'">
            {{ INSTALLATION_LABELS[row.installation]() }}
          </span>
        </template>
        <template #actions="{ row }">
          <CzButton
            variant="ghost"
            :disabled="!manages"
            :aria-label="$t('organizations.repositories.removeLabel', { name: row.name })"
            :aria-describedby="manages ? undefined : describedBy"
            @click="$emit('remove', row)"
          >
            {{ $t('organizations.repositories.remove') }}
          </CzButton>
        </template>
      </CzDataTable>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';

import type { RepositoryRow } from '../utils/rows';

type Mode = RepositoryRow['mode'];

const { pending } = defineProps<{
  rows: readonly RepositoryRow[];
  /** Whether the Member may change a Mode or remove a repository. */
  manages: boolean;
  /** The Mode asked for on each row whose change is in flight, by repository id. */
  pending?: Readonly<Record<string, Mode>>;
  /** The id of the visible text that says why the controls are disabled. */
  describedBy?: string;
}>();

const emit = defineEmits<{
  mode: [row: RepositoryRow, mode: Mode];
  remove: [row: RepositoryRow];
}>();

const { t } = useI18n();
const age = useAge();
const id = useId();

// Literal `t()` calls: `i18n:report` sees a key only there.
const INSTALLATION_LABELS = {
  active: () => t('organizations.repositories.installation.active'),
  suspended: () => t('organizations.repositories.installation.suspended'),
  missing: () => t('organizations.repositories.installation.missing'),
} satisfies Record<RepositoryRow['installation'], () => string>;

// Mode values are never translated.
const MODE_OPTIONS: readonly { value: Mode; label: Mode }[] = [
  { value: 'observe', label: 'observe' },
  { value: 'suggest', label: 'suggest' },
];

const label = computed(() => t('organizations.repositories.table'));
const columns = computed(() => [
  { key: 'name', label: t('organizations.repositories.columns.name') },
  { key: 'mode', label: t('organizations.repositories.columns.mode') },
  { key: 'lastTask', label: t('organizations.repositories.columns.lastTask') },
  { key: 'week', label: t('organizations.repositories.columns.week'), align: 'end' as const },
  { key: 'installation', label: t('organizations.repositories.columns.installation') },
  { key: 'actions', label: t('organizations.repositories.columns.actions') },
]);

const rowKey = (row: RepositoryRow): string => row.id;

function shownMode(row: RepositoryRow): Mode {
  return pending?.[row.id] ?? row.mode;
}

function changeMode(row: RepositoryRow, mode: string | undefined): void {
  if (mode === 'observe' || mode === 'suggest') {
    if (mode !== row.mode) emit('mode', row, mode);
  }
}
</script>
