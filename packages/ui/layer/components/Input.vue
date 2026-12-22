<template>
  <input
    :id="id"
    v-model="model"
    class="input-field w-full max-md:h-11"
    :class="invalid && 'border-danger'"
    :aria-describedby="describedBy"
    :aria-invalid="invalid || undefined"
  />
</template>

<script setup lang="ts" generic="Value extends string | number = string">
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

/** A `type="number"` input gives a number, and text while it cannot cast the value. */
const model = defineModel<Value>();
</script>
