<template>
  <aside
    class="panel flex flex-col overflow-hidden max-xl:min-h-0 max-xl:flex-1 xl:sticky xl:top-22 xl:max-h-[calc(100dvh-7rem)] xl:min-h-120"
  >
    <div class="section-title">
      <!-- Inside the phone sheet the dialog title already names this; a second one is heard twice. -->
      <h2 class="m-0 text-xs font-650" :aria-hidden="inDialog || undefined">
        {{ $t('dashboard.inspector.title') }}
      </h2>
      <span class="h-1.5 w-1.5 rounded-full" :class="task ? 'bg-ink' : 'bg-muted'" />
    </div>

    <template v-if="task">
      <div class="min-h-0 flex-1 overflow-y-auto p-4">
        <div class="flex items-center gap-2">
          <p class="m-0 mono text-link">{{ task.id }}</p>
          <CzStateLabel :state="task.status" :label="stateLabel(task.status)" />
        </div>
        <h3 v-if="subject?.title" class="mb-0 mt-2 text-sm font-650 leading-snug">
          {{ subject.title }}
        </h3>
        <p class="mb-0 mt-1 text-xs text-muted">{{ meta }}</p>

        <dl class="my-4 grid grid-cols-2 border border-line">
          <div class="border-line p-3" :class="task.result ? 'border-b border-ie' : 'col-span-2'">
            <dt class="label-upper">{{ $t('dashboard.inspector.created') }}</dt>
            <dd class="mb-0 ms-0 mt-1.5 font-mono text-3xs text-ink">
              {{ new Date(task.createdAt).toLocaleString(locale) }}
            </dd>
          </div>
          <template v-if="task.result">
            <div class="border-b border-line p-3">
              <dt class="label-upper">{{ $t('dashboard.inspector.attempts') }}</dt>
              <dd class="mb-0 ms-0 mt-1.5 font-mono text-3xs text-ink">
                {{ task.result.attempts }}
              </dd>
            </div>
            <div class="border-ie border-line p-3">
              <dt class="label-upper">{{ $t('dashboard.inspector.tokens') }}</dt>
              <dd class="mb-0 ms-0 mt-1.5 font-mono text-3xs text-ink">
                {{ task.result.usage.totalTokens.toLocaleString(locale) }}
              </dd>
            </div>
            <div class="p-3">
              <dt class="label-upper">{{ $t('dashboard.inspector.verified') }}</dt>
              <dd
                class="mb-0 ms-0 mt-1.5 font-mono text-3xs"
                :class="task.result.verified ? 'text-ok' : 'text-muted'"
              >
                {{
                  task.result.verified
                    ? $t('dashboard.inspector.yes')
                    : $t('dashboard.inspector.no')
                }}
              </dd>
            </div>
          </template>
        </dl>

        <section v-if="task.result">
          <h3 class="m-0 label-upper">{{ $t('dashboard.inspector.summary') }}</h3>
          <p class="mb-0 mt-2 text-xs text-ink leading-relaxed">{{ task.result.summary }}</p>
        </section>

        <section v-if="findings.length > 0" class="mt-4">
          <h3 class="m-0 label-upper">
            {{ $t('dashboard.inspector.findings') }} · {{ findings.length }}
          </h3>
          <ul class="m-0 mt-2 list-none p-0">
            <li
              v-for="finding in findings"
              :key="finding.id"
              class="flex items-center gap-2 py-1.5 text-xs"
            >
              <span class="shrink-0 font-mono text-3xs text-muted">
                {{ severityLabel[finding.severity] }}
              </span>
              <span class="min-w-0 flex-1 truncate">{{ finding.title }}</span>
              <span class="shrink-0 font-mono text-3xs text-muted">
                {{ verdictLabel[finding.verdict] }}
              </span>
            </li>
          </ul>
        </section>

        <section v-if="checks.length > 0" class="mt-4">
          <h3 class="m-0 label-upper">{{ $t('dashboard.inspector.checks') }}</h3>
          <ul class="m-0 mt-2 list-none p-0">
            <li
              v-for="(check, index) in checks"
              :key="`${check.command}-${index}`"
              class="flex items-center gap-2 py-1.5 text-xs"
            >
              <span
                class="shrink-0 border rounded-md px-1.5 font-mono text-3xs"
                :class="
                  check.outcome === 'pass' ? 'border-line text-ok' : 'border-danger text-danger'
                "
              >
                {{ outcomeLabel[check.outcome] }}
              </span>
              <span class="min-w-0 flex-1 truncate">{{ check.kind ?? check.command }}</span>
              <span class="shrink-0 font-mono text-3xs text-muted">
                {{
                  $t('dashboard.inspector.duration', {
                    seconds: (check.durationMs / 1000).toFixed(1),
                  })
                }}
              </span>
            </li>
          </ul>
        </section>

        <section v-if="logLines.length > 0" class="mt-4">
          <h3 class="m-0 label-upper">{{ $t('dashboard.inspector.log') }}</h3>
          <ol class="m-0 mt-2 list-none p-0">
            <li
              v-for="(event, index) in logLines"
              :key="`${event.timestamp}-${index}`"
              class="py-1.5 text-xs"
            >
              <ClientOnly>
                <span class="font-mono text-3xs text-muted">
                  {{ new Date(event.timestamp).toLocaleTimeString(locale) }}
                </span>
              </ClientOnly>
              <span class="ms-2 font-mono text-3xs text-ink">{{ stateLabel(event.state) }}</span>
              <p class="m-0 text-muted leading-relaxed">{{ event.message }}</p>
            </li>
          </ol>
        </section>
      </div>

      <p v-if="failure" class="m-0 border-t border-line p-3 text-xs text-danger" role="alert">
        {{ failureLabel[failure] }}
      </p>
      <p
        v-else-if="loadFailed"
        class="m-0 border-t border-line p-3 text-xs text-danger"
        role="alert"
      >
        {{ $t('dashboard.inspector.loadFailed') }}
      </p>

      <!--
        The decision is the one thing on this page that cannot resolve itself. The server decides
        whether this Member may take it (`decision`); the bar only shows that answer. A `member`
        sees the controls disabled and the reason, and a submit records nothing.
      -->
      <form
        v-if="view._tag === 'Open' || view._tag === 'Disabled'"
        class="flex flex-col gap-2 border-t border-line p-3"
        @submit.prevent
      >
        <label class="sr-only" :for="commentId">{{ $t('dashboard.decision.comment') }}</label>
        <CzTextarea
          :id="commentId"
          v-model="comment"
          :placeholder="$t('dashboard.decision.comment')"
          :maxlength="COMMENT_LIMIT"
          :disabled="view._tag === 'Disabled' || pending !== null"
          rows="2"
        />
        <p v-if="view._tag === 'Disabled'" class="m-0 text-xs text-muted">
          {{ reasonLabel[view.reasonKey] }}
        </p>
        <div class="grid grid-cols-2 gap-2">
          <CzButton
            class="max-md:h-11"
            :disabled="view._tag === 'Disabled' || pending !== null"
            :loading="pending === 'rejected'"
            @click="submit('rejected')"
          >
            {{ $t('dashboard.decision.reject') }}
          </CzButton>
          <CzButton
            class="max-md:h-11"
            variant="primary"
            :disabled="view._tag === 'Disabled' || pending !== null"
            :loading="pending === 'approved'"
            @click="submit('approved')"
          >
            <Icon aria-hidden="true" class="h-3.5 w-3.5" name="lucide:check" />
            {{ $t('dashboard.decision.approve') }}
          </CzButton>
        </div>
      </form>

      <div v-else-if="view._tag === 'Recorded'" class="border-t border-line p-3">
        <p class="m-0 label-upper">{{ $t('dashboard.decision.recorded') }}</p>
        <p class="mb-0 mt-2 text-xs text-ink leading-relaxed">
          {{ approvalLabel[view.approval.decision] }} · {{ view.approval.actor }} ·
          {{ new Date(view.approval.decidedAt).toLocaleString(locale) }}
        </p>
        <p v-if="view.approval.comment" class="mb-0 mt-2 text-xs text-muted leading-relaxed">
          {{ view.approval.comment }}
        </p>
      </div>

      <div class="border-t border-line px-3 py-2">
        <NuxtLink
          class="min-h-8 inline-flex items-center gap-1 text-xs text-ink underline underline-offset-2 max-md:min-h-11"
          :to="`/tasks/${encodeURIComponent(task.id)}`"
        >
          {{ $t('dashboard.inspector.openTask') }}
          <Icon aria-hidden="true" class="h-3 w-3" name="lucide:arrow-right" />
        </NuxtLink>
      </div>
    </template>

    <div v-else class="min-h-52 grid place-items-center px-6 py-10 text-center xl:min-h-120">
      <div>
        <div class="mx-auto h-10 w-10 grid place-items-center border border-line bg-raised">
          <Icon aria-hidden="true" class="h-4 w-4 text-muted" name="lucide:search" />
        </div>
        <h3 class="mb-0 mt-4 text-sm font-650">{{ $t('dashboard.inspector.emptyTitle') }}</h3>
        <p class="mb-0 mt-2 text-xs text-muted leading-relaxed">
          {{ $t('dashboard.inspector.emptyBody') }}
        </p>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { subjectLine } from '~~/modules/dashboard/utils/task-view';

const { taskId, inDialog = false } = defineProps<{
  taskId?: string;
  /** The dialog around the inspector carries its name, so the heading is hidden from assistive tech. */
  inDialog?: boolean;
}>();

/** `approvalInput` caps the comment at the same length; the field says so before the server does. */
const COMMENT_LIMIT = 2_000;
const LOG_LINES = 5;

const { t, locale } = useI18n();
const stateLabel = useStateLabel();
const commentId = useId();
const comment = ref('');

const { overview } = useDashboardOverview();
const { detail, loadFailed, view, pending, failure, decide } = useTaskDecision(() => taskId);

// The overview row shows at once; the detail replaces it when `tasks.get` answers.
const task = computed(
  () => detail.value ?? overview.value.tasks.find((candidate) => candidate.id === taskId),
);
const subject = computed(() => subjectLine(task.value?.subject));

const meta = computed(() => {
  const current = task.value;
  if (current === undefined) return '';
  const line = subject.value;
  const parts = [
    current.repository,
    line === null
      ? undefined
      : line.kind === 'pull-request'
        ? t('dashboard.inspector.pullRequest', { number: line.number })
        : t('dashboard.inspector.issue', { number: line.number }),
    current.mode === undefined ? undefined : t('dashboard.inspector.mode', { mode: current.mode }),
  ];
  return parts.filter((part) => part !== undefined).join(' · ');
});

// The Finding the server names leads; the rest keep their order.
const findings = computed(() => {
  const all = detail.value?.result?.findings ?? [];
  const lead = detail.value?.primaryFindingId;
  return [
    ...all.filter((finding) => finding.id === lead),
    ...all.filter((finding) => finding.id !== lead),
  ];
});
const checks = computed(() => detail.value?.result?.checks ?? []);
const logLines = computed(() => task.value?.events.slice(-LOG_LINES) ?? []);

// Every key is spelled out, so `i18n:report` sees each one used.
const severityLabel = computed(() => ({
  critical: t('dashboard.inspector.severity.critical'),
  high: t('dashboard.inspector.severity.high'),
  medium: t('dashboard.inspector.severity.medium'),
  low: t('dashboard.inspector.severity.low'),
}));
const verdictLabel = computed(() => ({
  accepted: t('dashboard.inspector.verdict.accepted'),
  rejected: t('dashboard.inspector.verdict.rejected'),
  inconclusive: t('dashboard.inspector.verdict.inconclusive'),
}));
const outcomeLabel = computed(() => ({
  pass: t('dashboard.inspector.outcome.pass'),
  fail: t('dashboard.inspector.outcome.fail'),
}));
const approvalLabel = computed(() => ({
  approved: t('dashboard.decision.approved'),
  rejected: t('dashboard.decision.rejected'),
}));
const reasonLabel = computed(() => ({
  'dashboard.decision.closed.role': t('dashboard.decision.closed.role'),
  'dashboard.decision.closed.administratorsOnly': t('dashboard.decision.closed.administratorsOnly'),
  'dashboard.decision.closed.notAwaitingReview': t('dashboard.decision.closed.notAwaitingReview'),
}));
const failureLabel = computed(() => ({
  forbidden: t('dashboard.decision.failure.forbidden'),
  gone: t('dashboard.decision.failure.gone'),
  'not-waiting': t('dashboard.decision.failure.notWaiting'),
  conflict: t('dashboard.decision.failure.conflict'),
  unavailable: t('dashboard.decision.failure.unavailable'),
  unconfirmed: t('dashboard.inspector.loadFailed'),
  unknown: t('dashboard.decision.failure.unknown'),
}));

/** Only an `Open` bar decides: a disabled control and a submit both end here. */
async function submit(decision: 'approved' | 'rejected'): Promise<void> {
  if (view.value._tag !== 'Open' || pending.value !== null) return;
  await decide({ decision, comment: comment.value.trim() });
}

// A comment belongs to the Task it was typed for; carrying it to the next selection would attach
// a reason to a run it was never about.
watch(
  () => taskId,
  () => {
    comment.value = '';
  },
);
</script>
