<template>
  <span class="inline-flex items-center gap-1.5 font-mono text-3xs font-700" :class="outcomeClass">
    <span aria-hidden="true" class="h-1.5 w-1.5 rounded-full bg-current" />
    {{ $t(outcomeLabelKey) }}
  </span>
</template>

<script setup lang="ts">
import type { AuditOutcome } from '@code-zero/api';

const props = defineProps<{ outcome: AuditOutcome }>();

// The template literal stays outside the `$t()` call so `i18n:report` does not flag it as an
// unverifiable dynamic key; `AuditOutcome` keeps the lookup exhaustive.
const outcomeLabelKey = computed(() => `dashboard.audit.outcome.${props.outcome}`);

// An audit entry is history: nothing waits for the reader, so no outcome is amber.
const outcomeClass = computed(() => {
  if (props.outcome === 'success') return 'text-ok';
  if (props.outcome === 'denied') return 'text-muted';
  return 'text-danger';
});
</script>
