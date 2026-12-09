<template>
  <AppNavbar :title="$t('dashboard.header.title')">
    <AppLiveIndicator :state="live" />
    <InboxHeaderFacts :overview="overview" />
    <CzButton
      class="max-sm:h-11 max-sm:w-11 max-sm:px-0"
      variant="primary"
      aria-haspopup="dialog"
      @click="newTaskOpen = true"
    >
      <Icon aria-hidden="true" class="h-3.5 w-3.5 max-sm:h-4 max-sm:w-4" name="lucide:plus" />
      <span class="max-sm:sr-only">{{ $t('dashboard.newTask.title') }}</span>
    </CzButton>
  </AppNavbar>

  <div
    v-if="overview.tasks.length > 0"
    class="grid gap-4 p-4 sm:gap-6 sm:p-6 xl:grid-cols-[minmax(0,1fr)_20rem]"
  >
    <div class="min-w-0 flex flex-col gap-4 sm:gap-6">
      <InboxStrip :tasks="overview.tasks" @review="select" />
      <TaskTable
        ref="taskTable"
        :tasks="recent"
        :selected="selectedId"
        :label="$t('dashboard.queue.title')"
        @update:selected="select"
      />
    </div>

    <!-- Beside the table from `xl`; below it, a sheet that covers the page while a Task is open. -->
    <div
      :class="
        sheetOpen
          ? 'max-xl:fixed max-xl:inset-0 max-xl:z-40 max-xl:flex max-xl:flex-col max-xl:bg-canvas'
          : 'max-xl:hidden'
      "
    >
      <div class="flex justify-end border-b border-line xl:hidden">
        <button
          class="h-11 w-11 grid place-items-center text-ink hover:bg-raised"
          type="button"
          :aria-label="$t('dashboard.inbox.closeInspector')"
          @click="sheetOpen = false"
        >
          <Icon aria-hidden="true" class="h-4 w-4" name="lucide:x" />
        </button>
      </div>
      <TaskInspector :task-id="selectedId" />
    </div>
  </div>

  <div v-else class="p-4 sm:p-6">
    <CzEmptyState
      :title="$t('dashboard.queue.emptyTitle')"
      :body="$t('dashboard.queue.emptyBody')"
    />
  </div>

  <NewTaskDialog
    v-model:open="newTaskOpen"
    :pending="createPending"
    :error="createError"
    @submit="createTask"
  />
</template>

<script setup lang="ts">
import { useHotkeys } from '@tanstack/vue-hotkeys';
import { onKeyStroke, useMediaQuery } from '@vueuse/core';
import type { NewTaskRequest } from '~~/modules/dashboard/components/NewTaskForm.vue';
import { inboxTasks, recentTasks } from '~~/modules/dashboard/utils/task-view';

import { useShortcutsDialog } from '../../../modules/shared/composables/useAppShortcuts';

/** The Tasks the table lists; the Tasks page holds the rest. */
const RECENT_LIMIT = 20;

const { $orpc } = useNuxtApp();
const { t } = useI18n();
const { overview, live, refresh } = useDashboardOverview();

const recent = computed(() => recentTasks(overview.value.tasks, RECENT_LIMIT));

const selectedId = ref<string>();
// Below `xl` the inspector is a sheet. It opens when the reader picks a Task, never by itself.
const compact = useMediaQuery('(max-width: 1279px)');
const sheetOpen = ref(false);

/** A Task the reader picked: the inspector shows it, and on a phone the sheet opens. */
function select(id: string | undefined): void {
  if (id === undefined) return;
  selectedId.value = id;
  if (compact.value) sheetOpen.value = true;
}

onKeyStroke('Escape', () => {
  sheetOpen.value = false;
});

// The inspector starts on the Task that needs the Member most, else on the newest.
watch(
  () => overview.value.tasks,
  (tasks) => {
    if (tasks.length === 0) {
      selectedId.value = undefined;
      sheetOpen.value = false;
    } else if (!tasks.some((task) => task.id === selectedId.value)) {
      selectedId.value = (inboxTasks(tasks)[0] ?? recentTasks(tasks, 1)[0])?.id;
    }
  },
  { immediate: true },
);

const createPending = ref(false);
const createError = ref<string>();
const newTaskOpen = ref(false);

// A failure belongs to the attempt that produced it; reopening starts without it.
watch(newTaskOpen, (isOpen) => {
  if (isOpen) createError.value = undefined;
});

/**
 * Queues a task through the control plane.
 *
 * The record is persisted before the run is scheduled, so the board shows it through the live
 * stream while this call is still open — the response only decides whether an error is reported,
 * not when the task appears.
 */
async function createTask(request: NewTaskRequest): Promise<void> {
  if (createPending.value) return;
  createPending.value = true;
  createError.value = undefined;
  try {
    await $orpc.tasks.create(request);
    newTaskOpen.value = false;
  } catch {
    // Refusals name a rule, not a value, but the server's text is still untrusted input this page
    // would render; the trail records which rule refused.
    createError.value = t('dashboard.newTask.failed');
  } finally {
    createPending.value = false;
  }
}

/** Refetches rather than clearing: the button says refresh, and it used to only blank the page. */
function refreshDashboard(): void {
  void refresh();
}

// Typed structurally rather than with `InstanceType`: the component is globally registered by the
// dashboard module, so there is no import here to take a type from.
const taskTable = useTemplateRef<{ focusFilter: () => void; orderedIds: string[] }>('taskTable');

/**
 * Walks the selection through the rows as they are displayed, which is what the table exposes:
 * sorting and filtering both reorder the queue, so `overview.tasks` is the wrong list to step.
 */
function moveSelection(offset: number): void {
  const ids = taskTable.value?.orderedIds ?? [];
  if (ids.length === 0) return;

  const current = selectedId.value === undefined ? -1 : ids.indexOf(selectedId.value);
  // With nothing selected, `j` enters at the top of the queue and `k` at the bottom.
  const next =
    current === -1
      ? offset > 0
        ? 0
        : ids.length - 1
      : Math.min(Math.max(current + offset, 0), ids.length - 1);

  selectedId.value = ids[next];
}

// Stands down while the new-task dialog or the shortcut sheet is open, so keys meant for them leave
// the page alone. Keys typed in a field, such as the filter or the comment, never reach these
// bindings: single keys ignore text inputs by default.
const modalOpen = useModalDialogOpen();
const sheetShown = useShortcutsDialog();
const notWhileModalOpen = { enabled: () => !modalOpen.value && !sheetShown.value };

// The sheet under `?` lists these; keep the two in step when either changes.
useHotkeys([
  { hotkey: 'J', callback: () => moveSelection(1), options: notWhileModalOpen },
  { hotkey: 'K', callback: () => moveSelection(-1), options: notWhileModalOpen },
  { hotkey: 'R', callback: refreshDashboard, options: notWhileModalOpen },
  {
    hotkey: '/',
    callback: () => taskTable.value?.focusFilter(),
    // Otherwise the slash lands in the field it just focused.
    options: { ...notWhileModalOpen, preventDefault: true },
  },
]);
</script>
