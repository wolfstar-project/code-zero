<template>
  <CzTooltipProvider>
    <CzToastViewport label="Notifications">
      <div class="min-h-dvh bg-canvas text-ink">
        <header
          class="sticky top-0 z-10 min-h-14 flex items-center justify-between gap-4 border-b border-line bg-canvas px-4 py-2"
        >
          <div class="flex flex-col">
            <h1 class="m-0 text-sm font-700">Design</h1>
            <p class="m-0 text-3xs text-muted">
              Every shared component, in every variant and state. Development only.
            </p>
          </div>
          <div class="w-40">
            <CzField label="Scheme">
              <template #default="field">
                <CzSelect v-model="scheme" v-bind="field" :options="SCHEMES" />
              </template>
            </CzField>
          </div>
        </header>

        <div class="mx-auto max-w-5xl flex flex-col gap-10 px-4 py-8">
          <section id="buttons" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Buttons</h2>
            <div class="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3">
              <template v-for="size in SIZES" :key="size">
                <span class="font-mono text-3xs text-muted">{{ size }}</span>
                <div class="flex flex-wrap items-center gap-2">
                  <CzButton v-for="variant in VARIANTS" :key="variant" :variant :size>
                    {{ BUTTON_LABELS[variant] }}
                  </CzButton>
                </div>
              </template>
              <span class="font-mono text-3xs text-muted">loading</span>
              <div class="flex flex-wrap items-center gap-2">
                <CzButton variant="primary" loading>Approving</CzButton>
                <CzButton loading>Saving</CzButton>
                <CzButton variant="primary" size="md" loading>Signing in</CzButton>
              </div>
              <span class="font-mono text-3xs text-muted">disabled</span>
              <div class="flex flex-wrap items-center gap-2">
                <CzButton variant="primary" disabled>Approve</CzButton>
                <CzButton disabled>Retry task</CzButton>
                <CzButton variant="danger" disabled>Reject</CzButton>
              </div>
              <span class="font-mono text-3xs text-muted">link</span>
              <div class="flex flex-wrap items-center gap-2">
                <CzButton to="/settings">Open settings</CzButton>
                <CzButton to="/settings" variant="ghost">Repository settings</CzButton>
                <CzButton to="/settings" loading>Opening settings</CzButton>
              </div>
            </div>
          </section>

          <section id="fields" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Fields</h2>
            <div class="grid gap-5 md:grid-cols-2">
              <CzField
                label="Repository"
                hint="The full name on the forge, for example wolfstar-project/code-zero."
              >
                <template #default="field">
                  <CzInput v-model="repository" v-bind="field" />
                </template>
              </CzField>
              <CzField
                label="Organization name"
                hint="Shown to every member."
                error="Enter a name with at least two characters."
              >
                <template #default="field">
                  <CzInput v-model="organizationName" v-bind="field" />
                </template>
              </CzField>
              <CzField label="Mode" hint="How much a task may do in this repository.">
                <template #default="field">
                  <CzSelect
                    v-model="mode"
                    v-bind="field"
                    :options="MODES"
                    placeholder="Choose a mode"
                  />
                </template>
              </CzField>
              <CzField label="Mode" error="Choose a mode before you save.">
                <template #default="field">
                  <CzSelect v-bind="field" :options="MODES" placeholder="Choose a mode" />
                </template>
              </CzField>
              <CzField
                label="Feedback for the agent"
                hint="The agent reads this before it starts the next task."
              >
                <template #default="field">
                  <CzTextarea v-model="feedback" v-bind="field" />
                </template>
              </CzField>
              <div class="flex flex-col gap-4">
                <CzField label="Email me when a task needs me" layout="inline">
                  <template #default="field">
                    <CzCheckbox v-model="notify" v-bind="field" />
                  </template>
                </CzField>
                <CzField
                  label="I accept the terms"
                  error="Accept the terms to continue."
                  layout="inline"
                >
                  <template #default="field">
                    <CzCheckbox v-bind="field" />
                  </template>
                </CzField>
                <CzField
                  label="Fix findings on their own"
                  hint="The agent pushes each fix to the pull request."
                  layout="inline"
                >
                  <template #default="field">
                    <CzSwitch v-model="autofix" v-bind="field" />
                  </template>
                </CzField>
                <CzField label="Suggest only" layout="inline">
                  <template #default="field">
                    <CzSwitch v-bind="field" />
                  </template>
                </CzField>
              </div>
            </div>
          </section>

          <section id="state-labels" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">State labels</h2>
            <div class="flex flex-wrap items-center gap-2">
              <CzStateLabel
                v-for="state in STATES"
                :key="state"
                :state
                :label="STATE_LABELS[state]"
              />
            </div>
          </section>

          <section id="data-table" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Data table</h2>
            <p class="m-0 text-xs text-muted">
              Tab into the rows, move with the arrow keys, open with Enter or a click.
              <span v-if="activated">
                Last opened: <span class="font-mono">{{ activated }}</span>
              </span>
            </p>
            <div class="overflow-x-auto rounded-md border border-line">
              <CzDataTable
                v-model:selected="selectedTask"
                label="Tasks"
                :columns="TASK_COLUMNS"
                :rows="TASKS"
                :row-key="(task) => task.id"
                @activate="(task) => (activated = task.id)"
              >
                <template #id="{ row }">
                  <span class="font-mono text-3xs">{{ row.id }}</span>
                </template>
                <template #state="{ row }">
                  <CzStateLabel :state="row.state" :label="STATE_LABELS[row.state]" />
                </template>
                <template #pullRequest="{ row }">
                  <a :href="row.url" class="text-link">#{{ row.pullRequest }}</a>
                </template>
                <template #findings="{ row }">
                  <span class="font-mono tabular-nums">{{ row.findings }}</span>
                </template>
                <template #updated="{ row }">
                  <span class="font-mono text-3xs text-muted">{{ row.updated }}</span>
                </template>
              </CzDataTable>
            </div>
            <h3 class="m-0 text-xs text-muted font-650">Empty</h3>
            <div class="overflow-x-auto rounded-md border border-line">
              <CzDataTable
                label="Tasks with no rows"
                :columns="TASK_COLUMNS"
                :rows="NO_TASKS"
                :row-key="(task) => task.id"
              >
                <template #empty>
                  <CzEmptyState
                    title="No Tasks yet"
                    body="Open a pull request in a connected repository, or queue a task by hand."
                  />
                </template>
              </CzDataTable>
            </div>
          </section>

          <section id="diff" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Diff</h2>
            <CzDiff file="packages/core/runner/src/paths.ts" :lines="DIFF" />
            <CzDiff :lines="DIFF.slice(0, 3)" />
            <CzDiff file="packages/core/runner/src/paths.ts" :lines="DIFF_NUMBERED" />
            <CzDiff
              file="packages/core/runner/src/paths.ts"
              :lines="DIFF_NUMBERED"
              :cited="{ lines: [43, 44], label: 'cited line' }"
              numbers="new"
              size="md"
              scroll-label="packages/core/runner/src/paths.ts"
            />
          </section>

          <section id="identity" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Avatars and count badges</h2>
            <div class="flex flex-wrap items-center gap-6">
              <div class="flex items-center gap-2">
                <CzAvatar name="Code Zero" src="/logo-mark.svg" />
                <span class="text-xs">With image</span>
              </div>
              <div class="flex items-center gap-2">
                <CzAvatar name="Ren Ito" />
                <span class="text-xs">Without image</span>
              </div>
              <div class="flex items-center gap-2">
                <CzAvatar name="maya" src="/missing-avatar.png" />
                <span class="text-xs">Broken image, one word</span>
              </div>
              <div class="flex items-center gap-2">
                <CzAvatar name="İlkay Işık" locale="tr" />
                <span class="text-xs">Turkish initials</span>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-6">
              <div class="flex items-center gap-2 text-xs">
                Inbox <CzCountBadge :count="0" tone="accent" />
                <span class="text-3xs text-muted">(0: renders nothing)</span>
              </div>
              <div class="flex items-center gap-2 text-xs">
                Findings <CzCountBadge :count="3" tone="neutral" />
              </div>
              <div class="flex items-center gap-2 text-xs">
                Inbox <CzCountBadge :count="3" tone="accent" />
              </div>
              <div class="flex items-center gap-2 text-xs">
                Inbox <CzCountBadge :count="128" tone="accent" />
              </div>
            </div>
          </section>

          <section id="overlays" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Overlays</h2>
            <div class="flex flex-wrap items-center gap-2">
              <CzDialog
                v-model:open="dialogOpen"
                title="Reject this Task?"
                description="The agent stops and leaves the pull request as it is."
                close-label="Close"
              >
                <template #trigger>
                  <CzButton>Open dialog</CzButton>
                </template>
                <template #default="{ close }">
                  <CzField label="Reason" hint="The agent reads this before it tries again.">
                    <template #default="field">
                      <CzTextarea v-model="reason" v-bind="field" />
                    </template>
                  </CzField>
                  <div class="flex justify-end gap-2">
                    <CzButton variant="ghost" @click="close">Cancel</CzButton>
                    <CzButton variant="danger" @click="close">Reject</CzButton>
                  </div>
                </template>
              </CzDialog>

              <CzScreenOverlay title="Task cz_7h2k9q" close-label="Close">
                <template #trigger>
                  <CzButton>Open screen overlay</CzButton>
                </template>
                <template #navigation>
                  <nav aria-label="Task sections" class="flex flex-col gap-1">
                    <a href="#overlay-findings" class="text-xs text-ink">Findings</a>
                    <a href="#overlay-checks" class="text-xs text-ink">Checks</a>
                    <a href="#overlay-evidence" class="text-xs text-ink">Evidence</a>
                  </nav>
                </template>
                <div class="flex flex-col gap-3">
                  <CzStateLabel
                    class="self-start"
                    state="needs-human"
                    :label="STATE_LABELS['needs-human']"
                  />
                  <p class="m-0 text-xs">
                    The agent found 3 findings in pull request #128 and waits for your decision.
                  </p>
                  <CzDiff file="packages/core/runner/src/paths.ts" :lines="DIFF" />
                </div>
              </CzScreenOverlay>

              <CzMenu :items="MENU_ITEMS">
                <template #trigger>
                  <CzButton>Menu, side bottom</CzButton>
                </template>
              </CzMenu>
              <CzMenu :items="MENU_ITEMS" side="top">
                <template #trigger>
                  <CzButton>Menu, side top</CzButton>
                </template>
              </CzMenu>

              <CzPopover label="Mode">
                <template #trigger>
                  <CzButton>Open popover</CzButton>
                </template>
                <p class="m-0">
                  <span class="font-650">observe</span> reads the pull request and reports findings.
                  It never writes to the repository.
                </p>
              </CzPopover>

              <CzTooltip text="Copy the task id">
                <button type="button" class="btn-icon" aria-label="Copy">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    class="size-3.5"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                  >
                    <rect x="5" y="5" width="8" height="8" rx="1.5" />
                    <path d="M3 11V4.5A1.5 1.5 0 0 1 4.5 3H11" />
                  </svg>
                </button>
              </CzTooltip>
              <CzTooltip text="Shows below its trigger" side="bottom">
                <CzButton variant="ghost">Tooltip, side bottom</CzButton>
              </CzTooltip>
            </div>
          </section>

          <section id="tabs" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Tabs</h2>
            <CzTabs :tabs="TABS">
              <template #findings>
                <p class="m-0 text-xs">3 findings: 1 high, 2 low.</p>
              </template>
              <template #checks>
                <p class="m-0 text-xs">4 checks passed, 1 failed.</p>
              </template>
              <template #evidence>
                <p class="m-0 text-xs">The diff, the checks and the logs of this task.</p>
              </template>
            </CzTabs>
          </section>

          <section id="toasts" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Toasts</h2>
            <div class="flex flex-wrap items-center gap-2">
              <CzButton @click="showToasts">Show the three toasts</CzButton>
            </div>
          </section>

          <section id="loading" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Skeleton and empty state</h2>
            <div aria-busy="true" aria-label="Loading tasks" class="flex flex-col gap-2">
              <CzSkeleton class="h-9 w-full" />
              <CzSkeleton class="h-9 w-full" />
              <CzSkeleton class="h-9 w-2/3" />
            </div>
            <CzEmptyState
              title="Nothing needs you"
              body="When the agent stops on a task and waits for your decision, the task shows here."
            >
              <template #action>
                <CzButton variant="primary">Queue a task</CzButton>
              </template>
            </CzEmptyState>
          </section>

          <section id="code" class="scroll-mt-20 flex flex-col gap-3">
            <h2 class="m-0 border-b border-line pb-2 text-sm font-700">Keys and code</h2>
            <p class="m-0 flex flex-wrap items-center gap-1 text-xs">
              Open the command menu with <CzKbd>⌘</CzKbd><CzKbd>K</CzKbd>, go to the audit log with
              <CzKbd>g</CzKbd> then <CzKbd>a</CzKbd>.
            </p>
            <CzCodeBlock>{{ COMMANDS }}</CzCodeBlock>
          </section>
        </div>
      </div>

      <CzToast
        v-for="toast in toasts"
        :key="toast.id"
        v-model:open="toast.open"
        :tone="toast.tone"
        :title="toast.title"
        :duration="toast.duration"
        close-label="Dismiss"
      >
        {{ toast.body }}
      </CzToast>
    </CzToastViewport>
  </CzTooltipProvider>
</template>

<script setup lang="ts">
import type { DataTableColumn, DiffLine, MenuItem, TaskState } from '@code-zero/ui/layer/types';

// A development tool, not a product surface: its own strings stay here in English, outside
// `packages/i18n`. The sample data uses the nouns of `GLOSSARY.md`.
definePageMeta({ layout: false, auth: false });
useSeoMeta({ title: 'Design · Code Zero' });

const colorMode = useColorMode();
const SCHEMES = [
  { value: 'system', label: 'Device scheme' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;
const scheme = computed({
  get: () => colorMode.preference,
  set: (value: string | undefined) => {
    colorMode.preference = value ?? 'system';
  },
});

const SIZES = ['sm', 'md'] as const;
const VARIANTS = ['primary', 'secondary', 'ghost', 'danger'] as const;
const BUTTON_LABELS: Record<(typeof VARIANTS)[number], string> = {
  primary: 'Approve',
  secondary: 'Retry task',
  ghost: 'Cancel',
  danger: 'Reject',
};

const MODES = [
  { value: 'observe', label: 'observe' },
  { value: 'suggest', label: 'suggest' },
  { value: 'fix', label: 'fix' },
  { value: 'autonomous', label: 'autonomous' },
] as const;

const repository = ref('wolfstar-project/code-zero');
const organizationName = ref('W');
const mode = ref<string>();
const feedback = ref('');
const notify = ref(true);
const autofix = ref(false);
const reason = ref('');

const STATES = ['queued', 'running', 'completed', 'needs-human', 'failed'] as const;
const STATE_LABELS: Record<TaskState, string> = {
  queued: 'queued',
  running: 'running',
  completed: 'completed',
  'needs-human': 'needs you',
  failed: 'failed',
};

interface SampleTask {
  id: string;
  repository: string;
  pullRequest: number;
  url: string;
  state: TaskState;
  findings: number;
  updated: string;
}

const TASK_COLUMNS: readonly DataTableColumn[] = [
  { key: 'id', label: 'Task' },
  { key: 'repository', label: 'Repository' },
  { key: 'pullRequest', label: 'Pull request' },
  { key: 'state', label: 'State' },
  { key: 'findings', label: 'Findings', align: 'end' },
  { key: 'updated', label: 'Updated', align: 'end' },
];

const TASKS: readonly SampleTask[] = [
  {
    id: 'cz_7h2k9q',
    repository: 'wolfstar-project/code-zero',
    pullRequest: 128,
    url: '#pull-request-128',
    state: 'needs-human',
    findings: 3,
    updated: '2026-12-01 14:02',
  },
  {
    id: 'cz_4m8p1x',
    repository: 'wolfstar-project/code-zero',
    pullRequest: 127,
    url: '#pull-request-127',
    state: 'running',
    findings: 0,
    updated: '2026-12-01 13:58',
  },
  {
    id: 'cz_9r3t6v',
    repository: 'example-org/billing-service',
    pullRequest: 42,
    url: '#pull-request-42',
    state: 'completed',
    findings: 1,
    updated: '2026-12-01 12:40',
  },
  {
    id: 'cz_2w5y8z',
    repository: 'example-org/web-client',
    pullRequest: 311,
    url: '#pull-request-311',
    state: 'failed',
    findings: 0,
    updated: '2026-12-01 11:17',
  },
  {
    id: 'cz_6b1n4c',
    repository: 'example-org/web-client',
    pullRequest: 312,
    url: '#pull-request-312',
    state: 'queued',
    findings: 0,
    updated: '2026-12-01 11:16',
  },
];
const NO_TASKS: readonly SampleTask[] = [];

const COMMANDS = 'zero doctor\nzero review --json';

const selectedTask = ref<string>('cz_9r3t6v');
const activated = ref<string>();

const DIFF: readonly DiffLine[] = [
  {
    _tag: 'context',
    text: 'export function resolveInCheckout(root: string, path: string): string {',
  },
  { _tag: 'removed', text: '  return join(root, path);' },
  { _tag: 'added', text: '  const resolved = resolve(root, path);' },
  { _tag: 'added', text: '  if (!resolved.startsWith(`${root}${sep}`)) {' },
  { _tag: 'added', text: "    throw new Error('The path leaves the checkout.');" },
  { _tag: 'added', text: '  }' },
  { _tag: 'added', text: '  return resolved;' },
  { _tag: 'context', text: '}' },
];

// The same lines with their numbers on both sides of the change.
const DIFF_NUMBERED: readonly DiffLine[] = [
  { _tag: 'context', text: DIFF[0]!.text, oldLine: 41, newLine: 41 },
  { _tag: 'removed', text: DIFF[1]!.text, oldLine: 42 },
  { _tag: 'added', text: DIFF[2]!.text, newLine: 42 },
  { _tag: 'added', text: DIFF[3]!.text, newLine: 43 },
  { _tag: 'added', text: DIFF[4]!.text, newLine: 44 },
  { _tag: 'added', text: DIFF[5]!.text, newLine: 45 },
  { _tag: 'added', text: DIFF[6]!.text, newLine: 46 },
  { _tag: 'context', text: DIFF[7]!.text, oldLine: 43, newLine: 47 },
];

const MENU_ITEMS: readonly MenuItem[] = [
  { _tag: 'action', label: 'Retry task', onSelect: () => notifyAction('Task queued again') },
  { _tag: 'action', label: 'Copy task id', onSelect: () => notifyAction('Task id copied') },
  { _tag: 'link', label: 'Repository settings', to: '/settings' },
  { _tag: 'separator' },
  { _tag: 'action', label: 'Reject task', danger: true, onSelect: () => (dialogOpen.value = true) },
];

const dialogOpen = ref(false);

const TABS = [
  { value: 'findings', label: 'Findings' },
  { value: 'checks', label: 'Checks' },
  { value: 'evidence', label: 'Evidence' },
] as const;

interface SampleToast {
  id: number;
  open: boolean;
  tone: 'neutral' | 'ok' | 'danger';
  title: string;
  body: string;
  duration: number;
}

const toasts = ref<SampleToast[]>([]);
let nextToast = 0;

function pushToast(toast: Omit<SampleToast, 'id' | 'open'>): void {
  nextToast += 1;
  toasts.value.push({ ...toast, id: nextToast, open: true });
}

function showToasts(): void {
  // Long enough to inspect and screenshot; each still closes with its button or a swipe.
  const duration = 60_000;
  pushToast({
    tone: 'neutral',
    title: 'Task queued',
    body: 'cz_6b1n4c starts as soon as it can.',
    duration,
  });
  pushToast({
    tone: 'ok',
    title: 'Approval recorded',
    body: 'The agent pushes the fix to pull request #128.',
    duration,
  });
  pushToast({
    tone: 'danger',
    title: 'Could not reject the task',
    body: 'The server did not answer. Try again.',
    duration,
  });
}

function notifyAction(title: string): void {
  pushToast({
    tone: 'neutral',
    title,
    body: 'Sample action from the design page.',
    duration: 5000,
  });
}
</script>
