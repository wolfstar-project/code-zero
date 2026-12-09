<template>
  <span v-if="tally" class="font-mono text-3xs">
    <span :class="tally.passed > 0 ? 'text-ok' : 'text-muted'">{{
      $t('dashboard.inbox.pass', { count: tally.passed })
    }}</span>
    <template v-if="tally.failed > 0">
      <span aria-hidden="true" class="text-muted"> · </span>
      <span class="text-danger">{{ $t('dashboard.inbox.fail', { count: tally.failed }) }}</span>
    </template>
  </span>
</template>

<script setup lang="ts">
import type { DashboardTask } from '@code-zero/api';
import { checkTally } from '~~/modules/dashboard/utils/task-view';

/** The Checks of one Task as `3 pass · 1 fail`. Nothing for a Task without Checks. */
const { task } = defineProps<{ task: DashboardTask }>();

const tally = computed(() => checkTally(task.result?.checks ?? []));
</script>
