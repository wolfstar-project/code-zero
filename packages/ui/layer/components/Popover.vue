<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :side="side"
        :aria-label="label"
        :side-offset="4"
        class="z-50 max-w-80 rounded-md border border-line bg-raised p-3 text-xs text-ink"
        :class="
          animate &&
          'transition-[opacity,transform] duration-150 ease-out starting:scale-98 starting:opacity-0'
        "
      >
        <slot />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';

import { useOverlayMotion } from '../motion';

const { label, side = 'bottom' } = defineProps<{
  /** Names the popover for screen readers, from the app's i18n. */
  label: string;
  side?: 'top' | 'bottom';
}>();

defineSlots<{
  /** The control that opens the popover. */
  trigger: () => unknown;
  default?: () => unknown;
}>();

const open = defineModel<boolean>('open', { default: false });
const animate = useOverlayMotion();
</script>
