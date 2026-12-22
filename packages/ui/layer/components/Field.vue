<template>
  <div v-if="layout === 'inline'" class="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
    <slot v-bind="{ id, describedBy, invalid }" />
    <!-- On a phone the label is part of the touch target of the small control beside it. -->
    <label :for="id" class="text-xs text-ink max-md:min-h-11 max-md:flex max-md:items-center">
      {{ label }}
    </label>
    <p v-if="hint" :id="hintId" class="col-start-2 m-0 text-xs text-muted">{{ hint }}</p>
    <p v-if="error" :id="errorId" class="col-start-2 m-0 text-xs text-danger">{{ error }}</p>
  </div>
  <div v-else class="flex flex-col gap-1.5">
    <label :for="id" class="text-xs text-ink font-650">{{ label }}</label>
    <slot v-bind="{ id, describedBy, invalid }" />
    <p v-if="hint" :id="hintId" class="m-0 text-xs text-muted">{{ hint }}</p>
    <p v-if="error" :id="errorId" class="m-0 text-xs text-danger">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';

const {
  label,
  hint,
  error,
  layout = 'stacked',
} = defineProps<{
  label: string;
  /** Help shown under the control while it is valid and after it fails. */
  hint?: string;
  /** Marks the control invalid and names what to fix. */
  error?: string;
  /**
   * `stacked` puts the label above the control. `inline` puts the control before the label, for a
   * checkbox or a switch; the hint and the error stay under the label.
   */
  layout?: 'stacked' | 'inline';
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
