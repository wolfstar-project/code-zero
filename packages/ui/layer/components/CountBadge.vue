<template>
  <span
    v-if="count > 0"
    class="h-4.5 min-w-4.5 inline-flex items-center justify-center rounded-full px-1 font-mono text-3xs font-500 tabular-nums"
    :class="tone === 'accent' ? 'bg-accent text-on-accent' : 'bg-raised text-ink'"
  >
    {{ count }}
  </span>
</template>

<script setup lang="ts">
// Renders nothing at zero, so a list with no waiting decision shows no badge.
const { count, tone } = defineProps<{
  count: number;
  /** `accent` is only for the count of decisions waiting for the signed-in Member. */
  tone: 'neutral' | 'accent';
}>();
</script>
