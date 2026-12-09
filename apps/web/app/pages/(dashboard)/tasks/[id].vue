<template>
  <AppNavbar :title="title">
    <AppLiveIndicator :state="live" />
  </AppNavbar>

  <!-- The bar is fixed to the bottom, so the page keeps room under its last section. -->
  <div
    class="flex flex-col gap-4 p-4 sm:gap-6 sm:p-6"
    :class="view._tag === 'None' ? '' : 'pb-60 md:pb-32'"
  >
    <header class="flex flex-col gap-2">
      <nav :aria-label="$t('dashboard.task.page.breadcrumb')">
        <ol class="m-0 flex list-none items-center gap-2 p-0 text-xs text-muted">
          <li>
            <NuxtLink
              class="max-md:min-h-11 inline-flex items-center text-muted underline-offset-2"
              to="/tasks"
            >
              {{ $t('dashboard.nav.tasks') }}
            </NuxtLink>
          </li>
          <li aria-hidden="true">›</li>
          <li class="font-mono text-ink" aria-current="page">{{ id }}</li>
        </ol>
      </nav>

      <template v-if="detail">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <CzStateLabel :state="detail.status" :label="stateLabel(detail.status)" />
          <TaskFacts :task="detail" />
        </div>
      </template>

      <p v-else-if="loadFailed && !notFound" class="m-0 text-xs text-danger" role="alert">
        {{ $t('dashboard.inspector.loadFailed') }}
      </p>
    </header>

    <!-- With no Finding and no file change, the left column is empty, so the page uses one. -->
    <div
      v-if="detail"
      class="grid items-start gap-4 sm:gap-6"
      :class="hasEvidence ? 'lg:grid-cols-[minmax(0,1fr)_26rem]' : 'max-w-3xl'"
    >
      <div v-if="hasEvidence" class="min-w-0 flex flex-col gap-4 sm:gap-6">
        <TaskFindings
          v-if="detail.result"
          :findings="detail.result.findings"
          :primary-id="detail.primaryFindingId"
          :selected-id="selectedId"
          @select="select"
        />
        <TaskFileDiff :views="views" :findings="detail.result?.findings ?? []" :focus="focus" />
      </div>
      <div class="min-w-0 flex flex-col gap-4 sm:gap-6">
        <TaskChecks v-if="detail.result" :checks="detail.result.checks" />
        <TaskLog :events="detail.events" />
      </div>
    </div>
  </div>

  <TaskDecisionBar v-if="id !== undefined" :task-id="id" />
</template>

<script setup lang="ts">
import { fileDiff, hunkFor } from '~~/modules/dashboard/utils/diff';
import { subjectLine } from '~~/modules/dashboard/utils/task-view';

const route = useRoute();
const stateLabel = useStateLabel();
const { live } = useDashboardOverview();

// A catch-all would give an array; this route names one segment.
const id = computed(() => {
  const param = 'id' in route.params ? route.params.id : undefined;
  return Array.isArray(param) ? param[0] : param;
});

const { detail, loadFailed, notFound, view } = useTaskDecision(id);

// The Task is not readable: the id is unknown, out of the active Organization's scope, or too
// long for `taskIdInput`. The control plane's message is never shown.
watch(
  notFound,
  (gone) => {
    if (gone) showError({ statusCode: 404 });
  },
  { immediate: true },
);

const hasEvidence = computed(
  () =>
    (detail.value?.result?.findings.length ?? 0) > 0 || (detail.value?.fileChanges.length ?? 0) > 0,
);

const title = computed(() => subjectLine(detail.value?.subject)?.title ?? id.value ?? '');
// The route announcer reads the document title, so each Task names itself.
useHead({ title: () => `${title.value} · Code Zero` });

// Every file is compared once per Task detail, here: the diff and the Finding lookup share it, so
// selecting a Finding costs no new comparison.
const views = computed(() => detail.value?.fileChanges.map((change) => fileDiff(change)) ?? []);

const selectedId = ref<string>();
const focus = ref<{ path: string; oldLine: number } | null>(null);

// A new object per selection, so selecting the same Finding again scrolls again.
function select(findingId: string): void {
  selectedId.value = findingId;
  const finding = detail.value?.result?.findings.find((candidate) => candidate.id === findingId);
  if (finding === undefined) return;
  const hit = hunkFor(views.value, finding.location);
  focus.value = hit === null ? null : { path: hit.path, oldLine: hit.oldLine };
}

// Another Task starts with no selection.
watch(id, () => {
  selectedId.value = undefined;
  focus.value = null;
});
</script>
