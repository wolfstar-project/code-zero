<template>
  <TooltipProvider :delay-duration="400">
    <slot />
  </TooltipProvider>
</template>

<script setup lang="ts">
import { TooltipProvider } from 'reka-ui';

// The app mounts this once around its layout. Every `CzTooltip` inside it shares one open delay,
// so moving between triggers shows the next tooltip at once.
defineSlots<{
  /** The app. Any `CzTooltip` in it uses this provider. */
  default?: () => unknown;
}>();
</script>
