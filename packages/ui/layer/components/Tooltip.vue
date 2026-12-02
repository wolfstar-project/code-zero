<template>
  <TooltipProvider :delay-duration="400">
    <TooltipRoot>
      <TooltipTrigger as-child>
        <slot />
      </TooltipTrigger>
      <TooltipPortal>
        <TooltipContent
          :side="side"
          :side-offset="4"
          class="z-50 max-w-64 rounded-md bg-ink px-2 py-1 text-3xs text-canvas"
          :class="animate && 'transition-opacity duration-120 ease-out starting:opacity-0'"
        >
          {{ text }}
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  </TooltipProvider>
</template>

<script setup lang="ts">
import {
  TooltipContent,
  TooltipPortal,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from 'reka-ui';

import { useOverlayMotion } from '../motion';

const { text, side = 'top' } = defineProps<{
  /** A short supplement to the trigger's own name. Never the only place a fact appears. */
  text: string;
  side?: 'top' | 'bottom';
}>();

defineSlots<{
  /** The element the tooltip describes. It must be focusable. */
  default: () => unknown;
}>();

const animate = useOverlayMotion();
</script>
