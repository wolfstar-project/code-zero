<template>
  <section class="panel overflow-hidden">
    <div class="section-title">
      <div class="flex items-center gap-2">
        <h2 class="m-0 whitespace-nowrap text-xs font-650">
          {{ $t('dashboard.audit.table.title') }}
        </h2>
        <CzCountBadge :count="rows.length" tone="neutral" />
      </div>
    </div>

    <form
      v-if="error !== 'forbidden'"
      class="flex flex-wrap items-end gap-3 border-b border-line p-3"
      role="search"
      :aria-label="$t('dashboard.audit.filters.aria')"
      @submit.prevent
    >
      <CzField class="w-full sm:w-72" :label="$t('dashboard.audit.table.columns.actor')">
        <template #default="field">
          <CzInput
            v-bind="field"
            ref="actorField"
            v-model="actor"
            name="actor"
            :maxlength="MAX_ACTOR_LENGTH"
            type="search"
            autocomplete="off"
            spellcheck="false"
            :placeholder="$t('dashboard.audit.filters.actorPlaceholder')"
            @update:model-value="commit"
          />
        </template>
      </CzField>
      <CzField class="w-full sm:w-72" :label="$t('dashboard.audit.table.columns.action')">
        <template #default="field">
          <CzInput
            v-bind="field"
            v-model="action"
            name="action"
            :maxlength="MAX_ACTION_LENGTH"
            type="search"
            autocomplete="off"
            spellcheck="false"
            :placeholder="$t('dashboard.audit.filters.actionPlaceholder')"
            @update:model-value="commit"
          />
        </template>
      </CzField>
      <CzButton v-if="filtered" data-clear class="max-md:h-11" @click="clear">
        {{ $t('dashboard.audit.filters.clear') }}
      </CzButton>
    </form>

    <!-- Only swaps out the table when there is nothing to show: a failed `loadMore` keeps its
         rows, and `error` and `rows` cannot both be non-empty for any other reason: a failed
         cursorless refresh clears `rows` itself, see `useAuditLogs`. -->
    <div v-if="error && rows.length === 0" class="px-3">
      <CzEmptyState
        :title="$t('dashboard.audit.error.title')"
        :body="$t(ERROR_MESSAGE_KEYS[error])"
      >
        <template v-if="error !== 'forbidden'" #action>
          <CzButton data-retry class="max-md:h-11" @click="$emit('retry')">
            {{ $t('dashboard.audit.error.retry') }}
          </CzButton>
        </template>
      </CzEmptyState>
    </div>

    <p v-else-if="rows.length === 0 && pending" class="m-0 px-3 py-8 text-xs text-muted">
      {{ $t('dashboard.audit.table.loading') }}
    </p>

    <div v-else-if="rows.length === 0" class="px-3">
      <CzEmptyState
        :title="
          filtered
            ? $t('dashboard.audit.table.emptyFilteredTitle')
            : $t('dashboard.audit.table.emptyTitle')
        "
        :body="
          filtered
            ? $t('dashboard.audit.table.emptyFilteredBody')
            : $t('dashboard.audit.table.emptyBody')
        "
      />
    </div>

    <template v-else>
      <!-- A phone has no room for five columns: one line per record, time first. -->
      <ul :aria-label="label" class="m-0 list-none p-0 md:hidden">
        <li
          v-for="row in rows"
          :key="row.id"
          class="min-h-11 flex items-center gap-2 border-t border-line px-3 text-xs first:border-t-0"
        >
          <time
            class="shrink-0 font-mono text-3xs text-muted"
            :datetime="row.occurredAt"
            :title="fullTime(row.occurredAt)"
          >
            {{ shortTime(row.occurredAt) }}
          </time>
          <span class="min-w-0 flex-1 truncate font-mono font-650" :title="row.action">
            {{ row.action }}
          </span>
          <AuditOutcomeBadge v-if="row.outcome" :outcome="row.outcome" />
        </li>
      </ul>

      <div class="overflow-x-auto max-md:hidden">
        <CzDataTable :columns="columns" :rows="rows" :row-key="rowKey" :label="label">
          <template #time="{ row }">
            <time
              class="font-mono text-3xs text-muted"
              :datetime="row.occurredAt"
              :title="fullTime(row.occurredAt)"
            >
              {{ shortTime(row.occurredAt) }}
            </time>
          </template>
          <template #actor="{ row }">{{ row.actorName }}</template>
          <template #action="{ row }">
            <span class="font-mono">{{ row.action }}</span>
          </template>
          <template #target="{ row }">
            <span class="block max-w-96 truncate">
              <span class="font-mono">{{ row.target }}</span>
              <span v-if="row.details" class="text-muted">
                {{ row.target ? ' · ' : '' }}{{ row.details }}
              </span>
            </span>
          </template>
          <!-- The hosted authentication trail records no outcome: the cell stays empty rather
               than claim the action succeeded. -->
          <template #outcome="{ row }">
            <AuditOutcomeBadge v-if="row.outcome" :outcome="row.outcome" />
          </template>
        </CzDataTable>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { useDebounceFn } from '@vueuse/core';
import { onScopeDispose } from 'vue';

import type { AuditLogError } from '../composables/useAuditLogs';
import type { AuditRow } from '../types/audit';
import {
  MAX_ACTION_LENGTH,
  MAX_ACTOR_LENGTH,
  auditFiltersFromQuery,
  queryFromAuditFilters,
} from '../utils/audit-filters';

/** How long the reader may pause while typing before the URL changes. */
const TYPING_PAUSE_MS = 300;

const { rows } = defineProps<{
  rows: AuditRow[];
  pending?: boolean;
  error?: AuditLogError | null;
}>();
defineEmits<{ retry: [] }>();

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();

// Spelled out rather than interpolated, so `i18n:report` can verify all three keys exist.
const ERROR_MESSAGE_KEYS: Readonly<Record<AuditLogError, string>> = {
  forbidden: 'dashboard.audit.error.forbidden',
  unauthorized: 'dashboard.audit.error.unauthorized',
  generic: 'dashboard.audit.error.generic',
};

const label = computed(() => t('dashboard.audit.table.title'));
const columns = computed(() => [
  { key: 'time', label: t('dashboard.audit.table.columns.time') },
  { key: 'actor', label: t('dashboard.audit.table.columns.actor') },
  { key: 'action', label: t('dashboard.audit.table.columns.action') },
  { key: 'target', label: t('dashboard.audit.table.columns.target') },
  { key: 'outcome', label: t('dashboard.audit.table.columns.outcome') },
]);

const rowKey = (row: AuditRow): string => row.id;

const shortFormat = computed(
  () => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'short' }),
);
const fullFormat = computed(
  () => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'medium' }),
);
const shortTime = (iso: string): string => shortFormat.value.format(new Date(iso));
const fullTime = (iso: string): string => fullFormat.value.format(new Date(iso));

// The URL is the state: the back button restores a filter, and a link shares it.
const filters = computed(() => auditFiltersFromQuery(route.query));
const filtered = computed(() => Object.keys(filters.value).length > 0);

// The fields show what the reader types; the URL follows after a pause, and the back button
// brings the URL's values back into the fields.
const actor = ref(filters.value.actor ?? '');
const action = ref(filters.value.action ?? '');

const commit = useDebounceFn(() => {
  const next = queryFromAuditFilters(
    auditFiltersFromQuery({ actor: actor.value, action: action.value }),
  );
  const current = queryFromAuditFilters(filters.value);
  if (next.actor !== current.actor || next.action !== current.action)
    void router.push({ query: next });
}, TYPING_PAUSE_MS);

// A pause still running when the reader leaves would push a query onto the next page.
onScopeDispose(() => commit.cancel());

watch(filters, (next) => {
  // The URL caught up with what the reader typed: nothing to undo.
  const typed = auditFiltersFromQuery({ actor: actor.value, action: action.value });
  if (next.actor === typed.actor && next.action === typed.action) return;
  // The URL moved elsewhere (Back): a pause still running is stale.
  commit.cancel();
  actor.value = next.actor ?? '';
  action.value = next.action ?? '';
});

function clear(): void {
  commit.cancel();
  actor.value = '';
  action.value = '';
  void router.push({ query: {} });
}

const actorField = useTemplateRef<{ $el: unknown }>('actorField');

/** Lets the page's `/` shortcut put the caret in the first filter without reaching into the DOM. */
function focusFilter(): void {
  const field = actorField.value?.$el;
  if (field instanceof HTMLElement) field.focus();
}

defineExpose({ focusFilter });
</script>
