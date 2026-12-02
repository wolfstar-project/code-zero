<template>
  <ToastProvider :label="label" :swipe-direction="direction === 'rtl' ? 'left' : 'right'">
    <slot />
    <ToastViewport
      :label="label"
      class="fixed bottom-4 end-4 z-60 m-0 w-[min(24rem,calc(100%-2rem))] flex list-none flex-col gap-2 p-0"
    />
  </ToastProvider>
</template>

<script setup lang="ts">
import { useTextDirection } from '@vueuse/core';
import { ToastProvider, ToastViewport } from 'reka-ui';

// The app mounts this once around its layout. Every `CzToast` inside it renders into the one
// viewport, so toasts stack instead of overlapping.
const { label } = defineProps<{
  /** Names the notification region for screen readers, from the app's i18n. */
  label: string;
}>();

defineSlots<{
  /** The app. Any `CzToast` in it shows in this viewport. */
  default?: () => unknown;
}>();

// A toast swipes away toward the inline end, the edge it sits on: right in LTR, left in RTL.
const direction = useTextDirection({ observe: true });
</script>
