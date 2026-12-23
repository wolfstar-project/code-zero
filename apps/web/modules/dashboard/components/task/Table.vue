<template>
  <section class="panel overflow-hidden">
    <div class="section-title">
      <div class="flex items-center gap-2">
        <h2 class="m-0 whitespace-nowrap text-xs font-650">{{ label }}</h2>
        <CzCountBadge :count="tasks.length" tone="neutral" />
      </div>

      <label v-if="!hideFilter" class="relative block w-32 sm:w-56">
        <span class="sr-only">{{ $t('common.table.filterLabel') }}</span>
        <CzInput
          ref="filterField"
          v-model="query"
          type="search"
          class="h-7 text-xs max-md:h-11"
          :placeholder="$t('common.table.filterPlaceholder')"
        />
        <CzKbd class="pointer-events-none absolute end-1.5 top-1/2 -translate-y-1/2 max-md:hidden">
          /
        </CzKbd>
      </label>
    </div>

    <p
      v-if="rows.length === 0 && tasks.length > 0"
      class="m-0 px-3 py-6 text-center text-xs text-muted"
    >
      {{ $t('common.table.noMatches') }}
    </p>

    <!-- A phone has no room for eight columns: one line per Task, state label first. -->
    <ul :aria-label="label" class="m-0 list-none p-0 md:hidden">
      <li v-for="task in rows" :key="task.id" class="border-t border-line">
        <button
          class="min-h-11 w-full flex items-center gap-2 px-3 text-start text-xs text-ink"
          :class="selected === task.id && 'bg-raised'"
          type="button"
          :aria-current="selected === task.id || undefined"
          @click="selected = task.id"
        >
          <CzStateLabel :state="task.status" :label="stateLabel(task.status)" />
          <span class="min-w-0 flex-1 truncate font-650">
            {{ task.repository }}
            <span v-if="subjectOf(task)" class="font-mono text-muted font-normal">
              #{{ subjectOf(task)?.number }}
            </span>
          </span>
          <span class="shrink-0 font-mono text-3xs text-muted">{{ age(task.updatedAt) }}</span>
        </button>
      </li>
    </ul>

    <div class="overflow-x-auto max-md:hidden">
      <CzDataTable
        v-model:selected="selected"
        :columns="columns"
        :rows="rows"
        :row-key="rowKey"
        :label="label"
      >
        <template #id="{ row }">
          <span class="font-mono text-link">{{ row.id }}</span>
        </template>
        <template #repository="{ row }">{{ row.repository }}</template>
        <template #pullRequest="{ row }">
          <span v-if="subjectOf(row)" class="block max-w-36 truncate">
            <span class="font-mono text-muted">#{{ subjectOf(row)?.number }}</span>
            {{ subjectOf(row)?.title }}
          </span>
        </template>
        <template #mode="{ row }">
          <span class="font-mono text-3xs text-muted">{{ row.mode }}</span>
        </template>
        <template #state="{ row }">
          <CzStateLabel :state="row.status" :label="stateLabel(row.status)" />
        </template>
        <template #findings="{ row }">
          <span v-if="row.result" class="font-mono">{{ row.result.findings.length }}</span>
        </template>
        <template #checks="{ row }"><TaskCheckTally :task="row" /></template>
        <template #updated="{ row }">
          <span class="font-mono text-3xs text-muted">{{ age(row.updatedAt) }}</span>
        </template>
      </CzDataTable>
    </div>

    <p
      v-if="tasks.length === 0 && emptyLabel"
      class="m-0 border-t border-line px-3 py-4 text-xs text-muted"
    >
      {{ emptyLabel }}
    </p>
  </section>
</template>

<script setup lang="ts">
import type { DashboardTask } from '@code-zero/api';
import { matchesTask, subjectLine } from '~~/modules/dashboard/utils/task-view';

/** The table of Tasks, as many as the page gives it, in the order it gives them. */
const {
  tasks,
  label,
  hideFilter = false,
  emptyLabel,
} = defineProps<{
  tasks: readonly DashboardTask[];
  /** The table's accessible name and its heading. */
  label: string;
  /** Hides the filter field, for a page whose own filters answer for the whole history. */
  hideFilter?: boolean;
  /** Said when the page gives no Task at all. */
  emptyLabel?: string;
}>();

const selected = defineModel<string>('selected');

const { t } = useI18n();
const stateLabel = useStateLabel();
const age = useAge();

const columns = computed(() => [
  { key: 'id', label: t('dashboard.queue.columns.id') },
  { key: 'repository', label: t('dashboard.queue.columns.repository') },
  { key: 'pullRequest', label: t('dashboard.queue.columns.pullRequest') },
  { key: 'mode', label: t('dashboard.queue.columns.mode') },
  { key: 'state', label: t('dashboard.queue.columns.state') },
  { key: 'findings', label: t('dashboard.queue.columns.findings') },
  { key: 'checks', label: t('dashboard.queue.columns.checks') },
  { key: 'updated', label: t('dashboard.queue.columns.updated'), align: 'end' as const },
]);

const query = ref('');
const rows = computed(() => tasks.filter((task) => matchesTask(task, query.value)));

const rowKey = (task: DashboardTask): string => task.id;
const subjectOf = (task: DashboardTask) => subjectLine(task.subject);

const filterField = useTemplateRef<{ $el: unknown }>('filterField');

/**
 * The ids in the order they are on screen. Keyboard selection walks what the reader sees, which
 * the filter changes.
 */
const orderedIds = computed(() => rows.value.map(rowKey));

function focusFilter(): void {
  const field = filterField.value?.$el;
  if (field instanceof HTMLElement) field.focus();
}

defineExpose({ focusFilter, orderedIds });
</script>
