<template>
  <div class="flex flex-col items-start gap-1 py-8">
    <p class="m-0 text-xs text-ink font-650">{{ title }}</p>
    <p v-if="body" class="m-0 max-w-prose text-xs text-muted">{{ body }}</p>
    <div v-if="$slots.action" class="mt-3">
      <slot name="action" />
    </div>
  </div>
</template>

<script setup lang="ts">
// Text first, no illustration.
const { title, body } = defineProps<{
  title: string;
  /** What to do next, in one or two sentences. */
  body?: string;
}>();

defineSlots<{
  /** One action that fills the empty space, for example a button that queues a Task. */
  action?: () => unknown;
}>();
</script>
