<template>
  <span
    class="inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-md border px-1.5 font-mono text-3xs font-500"
    :class="tone.label"
  >
    <span aria-hidden="true" class="size-1.5 shrink-0 rounded-full" :class="tone.dot" />
    {{ label }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import type { TaskState } from '../types';

const { state, label } = defineProps<{
  state: TaskState;
  /** The state's name in the page's language, for example `needs you`. Always lowercase. */
  label: string;
}>();

// `accent` means one thing: the Task waits for the signed-in Member. Only `needs-human` gets the
// fill. A failed Task keeps a neutral dot so it does not compete with it.
const TONES: Record<TaskState, { label: string; dot: string }> = {
  queued: { label: 'border-line text-muted', dot: 'bg-muted' },
  running: { label: 'border-line text-ink', dot: 'bg-ink' },
  completed: { label: 'border-line text-ok', dot: 'bg-ok' },
  'needs-human': { label: 'border-accent bg-accent text-on-accent', dot: 'bg-current' },
  failed: { label: 'border-line text-danger', dot: 'bg-muted' },
};

const tone = computed(() => TONES[state]);
</script>
