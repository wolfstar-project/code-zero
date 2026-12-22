<template>
  <AppNavbar :title="$t('dashboard.tasks.title')">
    <AppLiveIndicator :state="live" />
  </AppNavbar>

  <div class="flex flex-col gap-4 p-4 sm:gap-6 sm:p-6">
    <TaskFilters :filters="filters" @change="setQuery" />

    <AppListStatus
      :pending="list.isPending.value"
      :failed="failed"
      :pending-label="$t('dashboard.tasks.loading')"
      :failed-label="$t('dashboard.tasks.loadFailed')"
      @retry="list.refetch()"
    />

    <TaskTable
      v-if="tasks.length > 0"
      :tasks="tasks"
      :label="$t('dashboard.tasks.table')"
      hide-filter
      @update:selected="open"
    />

    <CzEmptyState
      v-else-if="list.isSuccess.value"
      :title="filtered ? $t('dashboard.tasks.emptyTitle') : $t('dashboard.queue.emptyTitle')"
      :body="emptyBody"
    />

    <nav
      v-if="pager.first !== null || pager.next !== null"
      class="flex items-center gap-2"
      :aria-label="$t('dashboard.tasks.pager.aria')"
    >
      <CzButton v-if="pager.first !== null" class="max-md:h-11" :to="pager.first">
        {{ $t('dashboard.tasks.pager.first') }}
      </CzButton>
      <CzButton v-if="pager.next !== null" class="max-md:h-11" :to="pager.next">
        {{ $t('dashboard.tasks.pager.next') }}
      </CzButton>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { keepPreviousData, useQuery } from '@tanstack/vue-query';
import {
  queryFromTaskFilters,
  taskFiltersFromQuery,
  type QueryOutput,
} from '~~/modules/dashboard/utils/task-filters';

/** Rows per page, the default of `tasks.list` written out so the page owns the number. */
const PAGE_SIZE = 50;

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { $orpc } = useNuxtApp();
const { overview, loaded, live } = useDashboardOverview();

// The URL is the state: the back button restores a page, and a link shares it.
const filters = computed(() => taskFiltersFromQuery(route.query));
const filtered = computed(() => {
  const { cursor: _cursor, ...rest } = filters.value;
  return Object.keys(rest).length > 0;
});

const list = useQuery({
  queryKey: computed(() => ['tasks', 'list', filters.value] as const),
  queryFn: () => $orpc.tasks.list({ ...filters.value, limit: PAGE_SIZE }),
  retry: false,
  // The old rows stay while the next page loads, so the table does not blink.
  placeholderData: keepPreviousData,
});

const tasks = computed(() => list.data.value?.tasks ?? []);
const failed = computed(() => list.isError.value && list.data.value === undefined);

/** What the reader sees when no Task is listed. Names the repository filter, which is exact. */
const emptyBody = computed(() => {
  if (!filtered.value) return t('dashboard.queue.emptyBody');
  const { repository } = filters.value;
  return repository === undefined
    ? t('dashboard.tasks.emptyBody')
    : t('dashboard.tasks.emptyRepositoryBody', { repository });
});

// The stream announces a change of any Task; the page refetches what it shows. The overview's own
// first answer is no change: the list is already on its way. An empty deployment answers with an
// empty stamp, so the first Task it ever gets is a change like any other.
const stamp = computed(() => overview.value.tasks.map((task) => task.id + task.updatedAt).join());
watch(
  () => [loaded.value, stamp.value] as const,
  ([, next], [wasLoaded, previous]) => {
    if (wasLoaded && next !== previous) void list.refetch({ cancelRefetch: false });
  },
);

/** The link to a page of this list: the same filters and `after`, or none for the first page. */
function pageLink(after: string | undefined): string {
  const { cursor: _cursor, ...rest } = filters.value;
  const next = after === undefined ? rest : { ...rest, cursor: after };
  return router.resolve({ query: queryFromTaskFilters(next) }).href;
}

const pager = computed(() => ({
  first: filters.value.cursor === undefined ? null : pageLink(undefined),
  next: list.data.value?.nextCursor == null ? null : pageLink(list.data.value.nextCursor),
}));

/** A filter change starts at the first page: the filters bring no cursor. */
function setQuery(query: QueryOutput): void {
  void router.push({ query });
}

function open(id: string | undefined): void {
  if (id !== undefined) void navigateTo(`/tasks/${encodeURIComponent(id)}`);
}

useHead({ title: () => `${t('dashboard.tasks.title')} · Code Zero` });
</script>
