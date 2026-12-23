<template>
  <AppNavbar :title="$t('dashboard.header.title')">
    <AppLiveIndicator :state="live" />
    <InboxHeaderFacts :overview="overview" />
    <CzButton
      class="max-sm:h-11 max-sm:w-11 max-sm:px-0"
      :variant="setupAction ? 'secondary' : 'primary'"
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
      <!-- The checklist replaces the strip, unless a Task with no Organization waits. -->
      <InboxStrip
        v-if="setup._tag !== 'Shown' || needsMember"
        :tasks="overview.tasks"
        @review="select"
      />
      <!-- A failed read is said beside the Tasks too. A pending one is not: it would flash on
           every load. -->
      <AppListStatus v-if="setup._tag === 'Failed'" v-bind="setupStatus" @retry="retrySetup" />
      <InboxChecklist
        v-if="setup._tag === 'Shown'"
        ref="checklist"
        :key="organizationId"
        :state="setup.state"
        :organization-id="organizationId ?? ''"
        :organization-name="activeOrganization?.name ?? ''"
        :suspended="setup.suspended"
        :needs-member="needsMember"
        @choose="openChooser"
      />
      <TaskTable
        ref="taskTable"
        :tasks="recent"
        :selected="selectedId"
        :label="$t('dashboard.queue.title')"
        @update:selected="select"
      />
      <NuxtLink
        class="max-md:min-h-11 inline-flex items-center self-start text-xs text-link underline-offset-2"
        to="/tasks"
      >
        {{ $t('dashboard.queue.allTasks') }}
      </NuxtLink>
    </div>

    <!-- Beside the table from `xl`; below it, a modal sheet that covers the page while a Task is
         open. One inspector is mounted at a time. -->
    <TaskInspector v-if="!compact" :task-id="selectedId" />
  </div>

  <div v-else-if="setup._tag !== 'None'" class="flex flex-col gap-4 p-4 sm:gap-6 sm:p-6">
    <template v-if="setup._tag === 'Shown'">
      <InboxChecklist
        ref="checklist"
        :key="organizationId"
        :state="setup.state"
        :organization-id="organizationId ?? ''"
        :organization-name="activeOrganization?.name ?? ''"
        :suspended="setup.suspended"
        :needs-member="false"
        @choose="openChooser"
      />
      <TaskTable
        ref="taskTable"
        :tasks="recent"
        :label="$t('dashboard.queue.title')"
        :empty-label="$t('dashboard.queue.none')"
      />
    </template>
    <AppListStatus v-else v-bind="setupStatus" @retry="retrySetup" />
  </div>

  <div v-else class="p-4 sm:p-6">
    <CzEmptyState
      :title="$t('dashboard.queue.emptyTitle')"
      :body="$t('dashboard.queue.emptyBody')"
    />
  </div>

  <CzScreenOverlay
    v-if="compact"
    v-model:open="sheetOpen"
    :title="$t('dashboard.inspector.title')"
    :close-label="$t('dashboard.inbox.closeInspector')"
  >
    <TaskInspector :task-id="selectedId" in-dialog />
  </CzScreenOverlay>

  <RepositoriesChooser
    v-if="organizationId !== undefined"
    :key="organizationId"
    v-model:open="chooserOpen"
    :organization-id="organizationId"
    :installation-id="chooserTarget"
    @close-auto-focus="keepFocus"
  />

  <NewTaskDialog
    v-model:open="newTaskOpen"
    :pending="createPending"
    :error="createError"
    @submit="createTask"
  />
</template>

<script setup lang="ts">
import { useHotkeys } from '@tanstack/vue-hotkeys';
import { useMediaQuery } from '@vueuse/core';
import type { NewTaskRequest } from '~~/modules/dashboard/components/NewTaskForm.vue';
import { inboxTasks, recentTasks } from '~~/modules/dashboard/utils/task-view';
import { useInboxOnboarding } from '~~/modules/onboarding/composables/useInboxOnboarding';
import { installedId } from '~~/modules/onboarding/utils/callback';

import { endsChord, useShortcutsDialog } from '../../../modules/shared/composables/useAppShortcuts';

/** The Tasks the table lists; the Tasks page holds the rest. */
const RECENT_LIMIT = 20;

const { $orpc } = useNuxtApp();
const { t } = useI18n();
// Before the other reads: the template needs the capabilities to choose what an empty Inbox shows.
const capabilities = await useAuthCapabilities();
const { overview, loaded, failed, live, refresh } = useDashboardOverview();
const { activeOrganization, organizationsRead, refresh: refreshOrganizations } = useOrganizations();
const member = useActiveMember();

/** Installations need an Organization to belong to, so both capabilities must be on. */
const serviceOn = computed(
  () => capabilities.value.installations && capabilities.value.organizations,
);
const organizationId = computed(() => (serviceOn.value ? activeOrganization.value?.id : undefined));
/** The Tasks of the Organization. An app administrator also reads Tasks that have none. */
const ownTasks = computed(() =>
  serviceOn.value
    ? overview.value.tasks.filter((task) => task.organizationId === organizationId.value)
    : overview.value.tasks,
);
const needsMember = computed(() => inboxTasks(overview.value.tasks).length > 0);
const setup = useInboxOnboarding({
  tasks: () => (loaded.value ? ownTasks.value.length : undefined),
  tasksFailed: failed,
  organizationsRead,
  retryOrganizations: () => void refreshOrganizations(),
  serviceOn,
  organizationId,
});
/** What stands for the checklist while a read is in flight, or after one failed. */
const setupStatus = computed(() => ({
  pending: setup.value._tag === 'Pending',
  failed: setup.value._tag === 'Failed',
  pendingLabel:
    setup.value._tag === 'Pending' && setup.value.of === 'tasks'
      ? t('dashboard.tasks.loading')
      : t('dashboard.onboarding.loading'),
  failedLabel:
    setup.value._tag === 'Failed' && setup.value.of === 'organizations'
      ? t('organizations.readStatus.failed')
      : t('dashboard.onboarding.loadFailed'),
}));
function retrySetup(): void {
  if (setup.value._tag === 'Failed') setup.value.retry();
}
/** The checklist holds the page's one primary action while it offers one. */
const setupAction = computed(
  () =>
    setup.value._tag === 'Shown' &&
    setup.value.state._tag === 'Checklist' &&
    !setup.value.state.readOnly &&
    setup.value.state.done < 2,
);

// The install callback names the new Installation in the address. The chooser opens for it once,
// and only when it is one of this Organization's: the address bar is untrusted.
const route = useRoute();
const router = useRouter();
const installed = computed(() => installedId(route.query));
const installations = useInstallations(organizationId, () => installed.value !== undefined);
const chooserOpen = ref(false);
const chooserTarget = ref<string>();

function openChooser(): void {
  chooserTarget.value = undefined;
  chooserOpen.value = true;
}

const stepsDone = computed(() =>
  setup.value._tag === 'Shown' && setup.value.state._tag === 'Checklist'
    ? setup.value.state.done
    : undefined,
);
let doneAtOpen: number | undefined;
watch(chooserOpen, (open) => {
  if (open) doneAtOpen = stepsDone.value;
});

const checklist = useTemplateRef<{ focusStep: () => void }>('checklist');

/**
 * A step that advanced took its button with it, so the dialog has nothing to give the focus back
 * to. The current step takes it.
 */
function keepFocus(event: Event): void {
  if (stepsDone.value === doneAtOpen || !checklist.value) return;
  event.preventDefault();
  checklist.value.focusStep();
}

watch(
  () =>
    member.value.manages &&
    installations.data.value?.find((item) => item.id === installed.value && !item.suspended)?.id,
  (id) => {
    if (typeof id !== 'string') return;
    chooserTarget.value = id;
    chooserOpen.value = true;
    // A reload or a way back must not open it again.
    void router.replace({ query: { ...route.query, installation: undefined } });
  },
  { immediate: true },
);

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

// Growing past `xl` puts the inspector beside the table; the sheet must not reopen on the way back.
watch(compact, (isCompact) => {
  if (!isCompact) sheetOpen.value = false;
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

/** Refetches the overview in place, so the page keeps showing the rows while it loads. */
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

// Stands down while the new-task dialog, the shortcut sheet or the phone inspector sheet is open,
// so keys meant for them leave the page alone. Keys typed in a field, such as the filter or the
// comment, never reach these bindings: single keys ignore text inputs by default.
const modalOpen = useModalDialogOpen();
const sheetShown = useShortcutsDialog();
const notWhileModalOpen = {
  enabled: () => !modalOpen.value && !sheetShown.value,
};

// The phone sheet is a modal dialog too: the app shortcuts (`g a`, `b`, `?`) stand down behind it,
// as they do for the new-task dialog. Synchronous, so a key pressed in the same tick sees it.
watch(
  () => sheetOpen.value && compact.value,
  (open) => {
    modalOpen.value = open;
  },
  { flush: 'sync' },
);
onBeforeUnmount(() => {
  modalOpen.value = false;
});

// The sheet under `?` lists these; keep the two in step when either changes.
useHotkeys([
  { hotkey: 'J', callback: () => moveSelection(1), options: notWhileModalOpen },
  { hotkey: 'K', callback: () => moveSelection(-1), options: notWhileModalOpen },
  {
    hotkey: 'R',
    // `g r` opens Repositories: its `r` is not a refresh. Checked per key, in the callback:
    // `enabled` is read when its dependencies change, not on each key.
    callback: () => {
      if (!endsChord()) refreshDashboard();
    },
    options: notWhileModalOpen,
  },
  {
    hotkey: '/',
    callback: () => taskTable.value?.focusFilter(),
    // Otherwise the slash lands in the field it just focused.
    options: { ...notWhileModalOpen, preventDefault: true },
  },
]);
</script>
