<template>
  <textarea
    :id="id"
    v-model="model"
    class="input-field h-auto min-h-20 w-full py-2"
    :class="invalid && 'border-danger'"
    :aria-describedby="describedBy"
    :aria-invalid="invalid || undefined"
  />
</template>

<script setup lang="ts">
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

const model = defineModel<string>();
</script>
