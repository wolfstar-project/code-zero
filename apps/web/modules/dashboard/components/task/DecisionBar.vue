<template>
  <!--
    The decision is the one thing on the Task page that cannot resolve itself. The server decides
    whether this Member may take it (`decision`); the bar only shows that answer. A `member` sees
    the controls disabled and the reason, and a submit records nothing.
  -->
  <div
    v-if="view._tag !== 'None'"
    ref="bar"
    role="region"
    :aria-label="$t('dashboard.task.decision.region')"
    class="fixed bottom-0 end-0 z-10 border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)]"
    :class="collapsed ? 'start-0 md:start-16' : 'start-0 md:start-52'"
  >
    <form
      v-if="view._tag === 'Open' || view._tag === 'Disabled'"
      class="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:gap-4"
      @submit.prevent
    >
      <div class="min-w-0 md:flex-1">
        <p v-if="resultLine !== ''" class="m-0 text-xs text-ink">{{ resultLine }}</p>
        <p class="m-0 text-xs text-muted">
          {{
            view._tag === 'Disabled'
              ? reasonLabel[view.reasonKey]
              : $t('dashboard.task.decision.audit')
          }}
        </p>
        <p v-if="failure" class="m-0 mt-1 text-xs text-danger" role="alert">
          {{ failureLabel[failure] }}
        </p>
        <p v-else-if="loadFailed" class="m-0 mt-1 text-xs text-danger" role="alert">
          {{ $t('dashboard.inspector.loadFailed') }}
        </p>
      </div>
      <label class="sr-only" :for="commentId">{{ $t('dashboard.decision.comment') }}</label>
      <CzTextarea
        :id="commentId"
        v-model="comment"
        class="md:w-80"
        :placeholder="$t('dashboard.decision.comment')"
        :maxlength="COMMENT_LIMIT"
        :disabled="view._tag === 'Disabled' || pending !== null"
        rows="1"
      />
      <div class="grid grid-cols-2 gap-2">
        <CzButton
          class="max-md:h-11"
          data-decision="rejected"
          :disabled="view._tag === 'Disabled' || pending !== null"
          :loading="pending === 'rejected'"
          @click="submit('rejected')"
        >
          {{ $t('dashboard.decision.reject') }}
        </CzButton>
        <CzButton
          class="max-md:h-11"
          variant="primary"
          data-decision="approved"
          :disabled="view._tag === 'Disabled' || pending !== null"
          :loading="pending === 'approved'"
          @click="submit('approved')"
        >
          <Icon aria-hidden="true" class="h-3.5 w-3.5" name="lucide:check" />
          {{ $t('dashboard.decision.approve') }}
        </CzButton>
      </div>
    </form>

    <!-- Focus lands here after a decision: the form that held it is gone, and the toast fades. -->
    <div v-else ref="recorded" class="px-4 py-3 outline-offset-[-2px]" role="status" tabindex="-1">
      <p class="m-0 text-xs text-ink">
        <span class="label-upper">{{ $t('dashboard.decision.recorded') }}</span>
        ·
        {{ approvalLabel[view.approval.decision] }} · {{ view.approval.actor }}
        <!-- The time zone is the viewer's, so the server cannot render it. The fallback keeps the
             line the same size, so it does not shift when the time arrives. -->
        <ClientOnly>
          · {{ new Date(view.approval.decidedAt).toLocaleString(locale) }}
          <template #fallback>
            <span aria-hidden="true"
              >·&nbsp;<span class="invisible">0000-00-00, 00:00:00</span></span
            >
          </template>
        </ClientOnly>
      </p>
      <p v-if="view.approval.comment" class="mb-0 mt-1 text-xs text-muted leading-relaxed">
        {{ view.approval.comment }}
      </p>
    </div>
  </div>

  <CzToast
    v-model:open="toastOpen"
    tone="ok"
    :title="$t('dashboard.task.decision.recorded')"
    :close-label="$t('dashboard.task.decision.dismiss')"
  />
</template>

<script setup lang="ts">
import { checkTally, findingTally } from '~~/modules/dashboard/utils/task-view';

const { taskId } = defineProps<{ taskId: string }>();

/** `approvalInput` caps the comment at the same length; the field says so before the server does. */
const COMMENT_LIMIT = 2_000;

const { t, locale } = useI18n();
const commentId = useId();
const comment = ref('');
const toastOpen = ref(false);
const collapsed = useSidebarCollapsed();
const bar = useTemplateRef<HTMLElement>('bar');
const recorded = useTemplateRef<HTMLElement>('recorded');

const { detail, loadFailed, view, pending, failure, decide } = useTaskDecision(() => taskId);

// The result before the decision: Findings by verdict, then the Checks. A Task with no Check, as
// an inconclusive Task often is, leaves the second sentence out; one with no Finding, the first.
const resultLine = computed(() => {
  const result = detail.value?.result;
  if (result === undefined) return '';
  const sentences: string[] = [];
  if (result.findings.length > 0) {
    const tally = findingTally(result.findings);
    const parts = [t('dashboard.task.decision.findingsAccepted', { count: tally.accepted })];
    if (tally.rejected > 0)
      parts.push(t('dashboard.task.decision.findingsRejected', { count: tally.rejected }));
    if (tally.inconclusive > 0)
      parts.push(t('dashboard.task.decision.findingsInconclusive', { count: tally.inconclusive }));
    sentences.push(`${parts.join(', ')}.`);
  }
  const checks = checkTally(result.checks);
  if (checks !== null)
    sentences.push(
      t('dashboard.task.decision.checksPass', {
        count: result.checks.length,
        passed: checks.passed,
      }),
    );
  return sentences.join(' ');
});

// Every key is spelled out, so `i18n:report` sees each one used.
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
  // The refetch decides what the Task shows. The toast says only that a decision stands, so a
  // CONFLICT that found the other Member's Approval does not claim it as this Member's.
  // `view` is read again: the refetch changed it, which TypeScript's narrowing above cannot see.
  const after: string = view.value._tag;
  if (after === 'Recorded' && failure.value === null) toastOpen.value = true;
  await nextTick();
  // The Approve or Reject button is disabled while the call runs, which drops its focus, and a
  // recorded decision removes the form. Either way a keyboard user would restart from the page top.
  if (after === 'Recorded') recorded.value?.focus();
  else bar.value?.querySelector<HTMLElement>(`[data-decision="${decision}"]`)?.focus();
}

watch(
  () => taskId,
  () => {
    comment.value = '';
  },
);
</script>
