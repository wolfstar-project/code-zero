<template>
  <SelectRoot v-model="model" :disabled="disabled">
    <SelectTrigger
      v-bind="$attrs"
      :id="id"
      class="input-field w-full inline-flex max-md:h-11 items-center justify-between gap-2 text-start"
      :class="[invalid && 'border-danger', disabled && 'cursor-not-allowed opacity-60']"
      :aria-describedby="describedBy"
      :aria-invalid="invalid || undefined"
    >
      <!-- Named from `options`: Reka registers no item on the server or before hydration. -->
      <SelectValue class="truncate" :class="chosen === undefined && 'text-muted'">
        {{ chosen?.label ?? placeholder }}
      </SelectValue>
      <SelectIcon class="text-muted">
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          class="size-3.5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </SelectIcon>
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        position="popper"
        :side-offset="4"
        class="z-50 min-w-[var(--reka-select-trigger-width)] rounded-md border border-line bg-raised p-1"
        :class="
          animate &&
          'transition-[opacity,transform] duration-150 ease-out starting:scale-98 starting:opacity-0'
        "
      >
        <SelectViewport>
          <SelectItem
            v-for="option in options"
            :key="option.value"
            :value="option.value"
            class="h-8 flex max-md:h-11 cursor-default items-center justify-between gap-3 rounded-md px-2 text-xs text-ink outline-none data-[highlighted]:bg-canvas"
          >
            <SelectItemText>{{ option.label }}</SelectItemText>
            <SelectItemIndicator>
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
            </SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<script setup lang="ts" generic="Value extends string = string">
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui';
import { computed } from 'vue';

import { useOverlayMotion } from '../motion';

// `SelectRoot` renders no element, so a class or an attribute belongs on the trigger.
defineOptions({ inheritAttrs: false });

const {
  options,
  placeholder,
  id,
  describedBy,
  invalid = false,
  disabled = false,
} = defineProps<{
  options: readonly { value: Value; label: string }[];
  /** Shown while no option is chosen. */
  placeholder?: string;
  /** From `CzField`: the id its label points at. */
  id?: string;
  /** From `CzField`: the ids of the hint and the error. */
  describedBy?: string;
  /** From `CzField`: whether the value failed validation. */
  invalid?: boolean;
  /** Blocks changing the value. Say why in text the control's `describedBy` points at. */
  disabled?: boolean;
}>();

const model = defineModel<Value>();
const chosen = computed(() => options.find((option) => option.value === model.value));
const animate = useOverlayMotion();
</script>
