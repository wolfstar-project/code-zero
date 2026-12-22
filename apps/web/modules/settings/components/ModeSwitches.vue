<template>
  <div class="flex flex-wrap gap-x-6 gap-y-2">
    <CzField
      v-for="mode in modes"
      :key="mode"
      v-slot="field"
      layout="inline"
      :label="$t(MODE_LABEL_KEYS[mode])"
    >
      <CzSwitch
        v-bind="field"
        :model-value="model.includes(mode)"
        :disabled="disabled || isRequiredMode(mode)"
        @update:model-value="toggle(mode, $event)"
      />
    </CzField>
  </div>
</template>

<script setup lang="ts">
import type { RunMode } from '@code-zero/shared';

import { isRequiredMode } from '../utils/form';
import { MODE_LABEL_KEYS } from '../utils/labels';

defineProps<{ modes: readonly RunMode[]; disabled: boolean }>();

/** The modes that are on. The form utils put them in their order when they are sent. */
const model = defineModel<RunMode[]>({ required: true });

function toggle(mode: RunMode, on: boolean): void {
  model.value = on ? [...model.value, mode] : model.value.filter((other) => other !== mode);
}
</script>
