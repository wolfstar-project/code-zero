<template>
  <section v-if="ordered.length > 0" class="panel">
    <div class="section-title">
      <h2 class="m-0 text-xs font-650">{{ $t('dashboard.task.findings.title') }}</h2>
      <span class="font-mono text-3xs text-muted">{{ ordered.length }} · {{ tallyLine }}</span>
    </div>
    <ul class="m-0 list-none p-0">
      <li
        v-for="finding in ordered"
        :key="finding.id"
        class="border-t border-line first:border-t-0"
      >
        <button
          type="button"
          class="w-full flex items-center gap-3 bg-transparent px-4 py-2 text-start text-xs text-ink max-md:min-h-11"
          :class="finding.id === selectedId ? 'bg-raised' : 'hover:bg-raised'"
          :aria-current="finding.id === selectedId || undefined"
          @click="emit('select', finding.id)"
        >
          <span class="w-16 shrink-0 font-mono text-3xs">{{
            severityLabel[finding.severity]
          }}</span>
          <span class="min-w-0 flex-1 truncate">{{ finding.title }}</span>
          <span
            v-if="finding.location"
            class="max-w-[40%] shrink truncate font-mono text-3xs text-muted max-md:hidden"
          >
            {{ finding.location.path }}:{{ finding.location.startLine }}
          </span>
          <span class="shrink-0 border border-line rounded-md px-1.5 font-mono text-3xs">
            {{ verdictLabel[finding.verdict] }}
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { Finding } from '@code-zero/shared';
import { findingTally } from '~~/modules/dashboard/utils/task-view';

const { findings, primaryId, selectedId } = defineProps<{
  findings: readonly Finding[];
  /** `TaskDetail.primaryFindingId`: the Finding that leads the list. */
  primaryId: string | null;
  selectedId?: string;
}>();

const emit = defineEmits<{ select: [id: string] }>();

const { t } = useI18n();

// The Finding the server names leads; the rest keep their order.
const ordered = computed(() => [
  ...findings.filter((finding) => finding.id === primaryId),
  ...findings.filter((finding) => finding.id !== primaryId),
]);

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

const tallyLine = computed(() => {
  const tally = findingTally(findings);
  return (['accepted', 'rejected', 'inconclusive'] as const)
    .filter((verdict) => tally[verdict] > 0)
    .map((verdict) => `${tally[verdict]} ${verdictLabel.value[verdict]}`)
    .join(', ');
});
</script>
