<template>
  <SwitchRoot
    :id="id"
    v-model="model"
    class="h-5 w-9 inline-flex shrink-0 items-center rounded-md border bg-raised p-0.5 disabled:cursor-not-allowed disabled:opacity-60 data-[state=checked]:border-ink data-[state=checked]:bg-ink"
    :class="invalid ? 'border-danger' : 'border-line-strong'"
    :aria-describedby="describedBy"
    :aria-invalid="invalid || undefined"
  >
    <SwitchThumb
      class="size-3.5 block rounded-sm bg-muted transition-transform duration-150 ease-out data-[state=checked]:translate-x-4 data-[state=checked]:bg-canvas rtl:data-[state=checked]:-translate-x-4"
    />
  </SwitchRoot>
</template>

<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui';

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
