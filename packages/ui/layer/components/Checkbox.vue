<template>
  <CheckboxRoot
    :id="id"
    v-model="model"
    class="size-4.5 grid shrink-0 place-items-center rounded-md border bg-raised text-canvas data-[state=checked]:border-ink data-[state=checked]:bg-ink"
    :class="invalid ? 'border-danger' : 'border-line-strong'"
    :aria-describedby="describedBy"
    :aria-invalid="invalid || undefined"
  >
    <CheckboxIndicator>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        class="size-3"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
      >
        <path d="M3 8.5 6.5 12 13 4.5" />
      </svg>
    </CheckboxIndicator>
  </CheckboxRoot>
</template>

<script setup lang="ts">
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui';

const {
  id,
  describedBy,
  invalid = false,
} = defineProps<{
  /** From `CzField`: the id its label points at. */
  id?: string;
  /** From `CzField`: the ids of the hint and the error. */
  describedBy?: string;
  /** From `CzField`: whether the value failed validation. */
  invalid?: boolean;
}>();

const model = defineModel<boolean>({ default: false });
</script>
