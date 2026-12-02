<template>
  <div class="flex flex-col gap-1.5">
    <label :for="id" class="text-xs text-ink font-650">{{ label }}</label>
    <slot v-bind="{ id, describedBy, invalid }" />
    <p v-if="hint" :id="hintId" class="m-0 text-3xs text-muted">{{ hint }}</p>
    <p v-if="error" :id="errorId" class="m-0 text-3xs text-danger">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';

const { label, hint, error } = defineProps<{
  label: string;
  /** Help shown under the control while it is valid and after it fails. */
  hint?: string;
  /** Marks the control invalid and names what to fix. */
  error?: string;
}>();

defineSlots<{
  /** The control. Bind these to it: `<CzInput v-bind="field" />`. */
  default: (field: { id: string; describedBy: string | undefined; invalid: boolean }) => unknown;
}>();

const id = useId();
const hintId = `${id}-hint`;
const errorId = `${id}-error`;

const invalid = computed(() => Boolean(error));
const describedBy = computed(
  () => [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined,
);
</script>
