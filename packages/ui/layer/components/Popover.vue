<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :side="side"
        :side-offset="4"
        class="z-50 max-w-80 rounded-md border border-line-strong bg-raised p-3 text-xs text-ink"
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

const { side = 'bottom' } = defineProps<{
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
