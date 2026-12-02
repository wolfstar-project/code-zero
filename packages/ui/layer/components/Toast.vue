<template>
  <ToastRoot
    v-model:open="open"
    :duration="duration"
    class="flex items-start gap-3 rounded-md border border-line-strong bg-canvas p-3 text-ink"
    :class="
      animate &&
      'transition-[opacity,transform] duration-200 ease-out starting:translate-y-2 starting:opacity-0'
    "
  >
    <span
      aria-hidden="true"
      class="mt-1 size-2 shrink-0 rounded-full"
      :class="{ neutral: 'bg-muted', ok: 'bg-ok', danger: 'bg-danger' }[tone]"
    />
    <div class="min-w-0 flex flex-1 flex-col gap-0.5">
      <ToastTitle class="text-xs font-650" :class="tone === 'danger' && 'text-danger'">{{
        title
      }}</ToastTitle>
      <ToastDescription v-if="$slots.default" class="text-3xs text-muted">
        <slot />
      </ToastDescription>
    </div>
    <ToastClose v-if="closeLabel" class="btn-icon size-7 shrink-0" :aria-label="closeLabel">
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        class="size-3"
        fill="none"
        stroke="currentColor"
        stroke-width="1.75"
      >
        <path d="m4 4 8 8m0-8-8 8" />
      </svg>
    </ToastClose>
  </ToastRoot>
</template>

<script setup lang="ts">
import { ToastClose, ToastDescription, ToastRoot, ToastTitle } from 'reka-ui';

import { useOverlayMotion } from '../motion';

// Renders inside the app's one `CzToastViewport`; it has no viewport of its own.
const {
  tone,
  title,
  closeLabel,
  duration = 5000,
} = defineProps<{
  /** `ok` for a recorded decision, `danger` for a failed action. */
  tone: 'neutral' | 'ok' | 'danger';
  title: string;
  /** The close button's accessible name. Without it, the toast closes on its own or by swipe. */
  closeLabel?: string;
  /** Milliseconds before the toast closes on its own. */
  duration?: number;
}>();

defineSlots<{
  /** Detail under the title. */
  default?: () => unknown;
}>();

const open = defineModel<boolean>('open', { default: true });
const animate = useOverlayMotion();
</script>
