<template>
  <section v-if="checks.length > 0" class="panel">
    <div class="section-title">
      <h2 class="m-0 text-xs font-650">{{ $t('dashboard.task.checks.title') }}</h2>
      <span class="font-mono text-3xs">
        <span :class="tally.failed === 0 ? 'text-ok' : 'text-danger'">
          {{
            tally.failed === 0
              ? $t('dashboard.inbox.pass', { count: tally.passed })
              : $t('dashboard.inbox.fail', { count: tally.failed })
          }}
        </span>
      </span>
    </div>
    <ul class="m-0 list-none p-0">
      <li
        v-for="(check, index) in checks"
        :key="`${check.command}-${index}`"
        class="flex items-center gap-3 border-t border-line px-4 py-2 text-xs first:border-t-0"
      >
        <span
          class="shrink-0 border rounded-md px-1.5 font-mono text-3xs"
          :class="check.outcome === 'pass' ? 'border-line text-ok' : 'border-danger text-danger'"
        >
          {{ outcomeLabel[check.outcome] }}
        </span>
        <span v-if="check.kind" data-kind class="shrink-0">{{ check.kind }}</span>
        <span class="min-w-0 flex-1 truncate font-mono text-3xs text-muted">{{
          check.command
        }}</span>
        <span class="shrink-0 font-mono text-3xs text-muted">
          {{
            $t('dashboard.inspector.duration', { seconds: (check.durationMs / 1000).toFixed(1) })
          }}
        </span>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { TaskDetailCheck } from '@code-zero/api';
import { checkTally } from '~~/modules/dashboard/utils/task-view';

const { checks } = defineProps<{ checks: readonly TaskDetailCheck[] }>();

const { t } = useI18n();

// `checks` is never empty where the tally shows, so the fallback only satisfies the type.
const tally = computed(() => checkTally(checks) ?? { passed: 0, failed: 0 });

const outcomeLabel = computed(() => ({
  pass: t('dashboard.inspector.outcome.pass'),
  fail: t('dashboard.inspector.outcome.fail'),
}));
</script>
