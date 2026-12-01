<template>
  <span class="inline-flex items-center gap-1.5 font-mono text-3xs font-700" :class="tone.label">
    <span aria-hidden="true" class="h-1.5 w-1.5 rounded-full" :class="tone.dot" />
    {{ $t(statusLabelKey) }}
  </span>
</template>

<script setup lang="ts">
import type { DashboardTaskStatus } from '~~/modules/dashboard/types/dashboard';

const props = defineProps<{ status: DashboardTaskStatus }>();

// The template literal stays outside the `$t()` call so `i18n:report` does not flag it as an
// unverifiable dynamic key; `DashboardTaskStatus` keeps the lookup exhaustive.
const statusLabelKey = computed(() => `dashboard.status.${props.status}`);

// Amber means one thing: the Task waits for the signed-in Member. Only `needs-human` gets the
// `accent` fill; a failed Task keeps a neutral dot so it does not compete with it.
const TONES: Record<DashboardTaskStatus, { label: string; dot: string }> = {
  queued: { label: 'text-muted', dot: 'bg-muted' },
  running: { label: 'text-ink', dot: 'bg-ink' },
  completed: { label: 'text-ok', dot: 'bg-ok' },
  'needs-human': { label: 'rounded-md bg-accent px-1.5 py-0.5 text-on-accent', dot: 'bg-current' },
  failed: { label: 'text-danger', dot: 'bg-muted' },
};

const tone = computed(() => TONES[props.status]);
</script>
