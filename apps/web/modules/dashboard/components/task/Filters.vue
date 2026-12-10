<template>
  <form
    class="panel flex flex-wrap items-start gap-x-6 gap-y-4 p-3"
    role="search"
    :aria-label="$t('dashboard.tasks.filters.aria')"
    @submit.prevent
  >
    <CzField
      class="w-full sm:w-56"
      :label="$t('dashboard.tasks.filters.repository')"
      :hint="$t('dashboard.tasks.filters.repositoryHint')"
    >
      <template #default="field">
        <CzInput
          v-bind="field"
          v-model="repository"
          type="search"
          autocomplete="off"
          spellcheck="false"
          :placeholder="$t('dashboard.tasks.filters.repositoryPlaceholder')"
          @update:model-value="changeRepository"
        />
      </template>
    </CzField>

    <fieldset class="m-0 min-w-0 border-0 p-0">
      <legend class="mb-1.5 p-0 text-xs text-ink font-650">
        {{ $t('dashboard.tasks.filters.state') }}
      </legend>
      <div class="flex flex-wrap gap-x-4 gap-y-1 max-md:gap-y-0">
        <CzField
          v-for="status in taskStatuses"
          :key="status"
          class="max-md:min-h-11 max-md:items-center"
          layout="inline"
          :label="stateLabel(status)"
        >
          <template #default="field">
            <CzCheckbox
              v-bind="field"
              :model-value="states.includes(status)"
              @update:model-value="(on: boolean | 'indeterminate') => toggle('state', status, on)"
            />
          </template>
        </CzField>
      </div>
    </fieldset>

    <fieldset class="m-0 min-w-0 border-0 p-0">
      <legend class="mb-1.5 p-0 text-xs text-ink font-650">
        {{ $t('dashboard.tasks.filters.mode') }}
      </legend>
      <div class="flex flex-wrap gap-x-4 gap-y-1 max-md:gap-y-0">
        <!-- Mode values are never translated. -->
        <CzField
          v-for="mode in taskModes"
          :key="mode"
          class="max-md:min-h-11 max-md:items-center"
          layout="inline"
          :label="mode"
        >
          <template #default="field">
            <CzCheckbox
              v-bind="field"
              :model-value="modes.includes(mode)"
              @update:model-value="(on: boolean | 'indeterminate') => toggle('mode', mode, on)"
            />
          </template>
        </CzField>
      </div>
    </fieldset>

    <div class="flex flex-wrap gap-3">
      <CzField class="w-36" :label="$t('dashboard.tasks.filters.from')">
        <template #default="field">
          <CzInput
            v-bind="field"
            type="date"
            :model-value="from ?? ''"
            :max="to"
            @update:model-value="(day: string | undefined) => setDay('from', day)"
          />
        </template>
      </CzField>
      <CzField class="w-36" :label="$t('dashboard.tasks.filters.to')">
        <template #default="field">
          <CzInput
            v-bind="field"
            type="date"
            :model-value="to ?? ''"
            :min="from"
            @update:model-value="(day: string | undefined) => setDay('to', day)"
          />
        </template>
      </CzField>
    </div>

    <CzButton v-if="active" class="self-end max-md:h-11" @click="clear">
      {{ $t('dashboard.tasks.filters.clear') }}
    </CzButton>
  </form>
</template>

<script setup lang="ts">
import { useDebounceFn } from '@vueuse/core';
import {
  queryFromTaskFilters,
  taskModes,
  taskStatuses,
  withDay,
  type QueryOutput,
  type TaskFilters,
} from '~~/modules/dashboard/utils/task-filters';

/** How long the reader may pause while typing a repository before the URL changes. */
const TYPING_PAUSE_MS = 300;

/** The filters the URL holds; the page owns them. */
const { filters } = defineProps<{ filters: TaskFilters }>();

/** The new URL query. A change always starts at the first page, so it carries no cursor. */
const emit = defineEmits<{ change: [query: QueryOutput] }>();

const stateLabel = useStateLabel();

const query = computed(() => queryFromTaskFilters({ ...filters, cursor: undefined }));
const states = computed(() => asList(query.value.state));
const modes = computed(() => asList(query.value.mode));
const from = computed(() => asList(query.value.from)[0]);
const to = computed(() => asList(query.value.to)[0]);
/** Whether any filter is set, so there is something to clear. */
const active = computed(() => Object.keys(query.value).length > 0);

function asList(value: string | string[] | undefined): string[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

// The field shows what the reader types; the URL follows after a pause, and the back button
// brings the URL's value back into the field.
const repository = ref(filters.repository ?? '');
watch(
  () => filters.repository,
  (next) => {
    // The URL caught up with what the reader typed: nothing to undo.
    if ((next ?? '') === repository.value.trim()) return;
    // The URL moved elsewhere (Back): a pause still running is stale.
    changeRepository.cancel();
    repository.value = next ?? '';
  },
);

function put(key: string, value: string | string[] | undefined): void {
  const next: QueryOutput = { ...query.value };
  if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0))
    delete next[key];
  else next[key] = value;
  emit('change', next);
}

const changeRepository = useDebounceFn((value: string | undefined) => {
  const trimmed = (value ?? '').trim();
  if (trimmed !== (filters.repository ?? '')) put('repository', trimmed);
}, TYPING_PAUSE_MS);

function toggle(key: 'state' | 'mode', value: string, on: boolean | 'indeterminate'): void {
  const current = asList(query.value[key]);
  // The canonical order, so the same choice always makes the same URL.
  const order: readonly string[] = key === 'state' ? taskStatuses : taskModes;
  put(
    key,
    order.filter((item) => (item === value ? on === true : current.includes(item))),
  );
}

function setDay(key: 'from' | 'to', day: string | undefined): void {
  emit('change', withDay(query.value, key, day ?? ''));
}

function clear(): void {
  changeRepository.cancel();
  repository.value = '';
  emit('change', {});
}
</script>
