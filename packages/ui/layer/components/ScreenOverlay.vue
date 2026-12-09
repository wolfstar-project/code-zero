<template>
  <DialogRoot v-model:open="open">
    <DialogTrigger v-if="$slots.trigger" as-child>
      <slot name="trigger" />
    </DialogTrigger>
    <DialogPortal>
      <DialogContent
        class="fixed inset-0 z-50 flex flex-col bg-canvas text-ink"
        :class="
          animate &&
          'transition-[opacity,transform] duration-200 ease-out starting:scale-99 starting:opacity-0'
        "
        aria-modal="true"
        :aria-describedby="undefined"
      >
        <header
          class="h-11 flex shrink-0 items-center justify-between gap-4 border-b border-line px-4"
        >
          <DialogTitle class="m-0 text-sm font-700">{{ title }}</DialogTitle>
          <DialogClose class="btn-icon max-md:h-11 max-md:w-11" :aria-label="closeLabel">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              class="size-3.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
            >
              <path d="m4 4 8 8m0-8-8 8" />
            </svg>
          </DialogClose>
        </header>
        <div class="min-h-0 flex flex-1 flex-col md:flex-row">
          <div
            v-if="$slots.navigation"
            class="shrink-0 overflow-y-auto border-b border-line p-3 md:w-56 md:border-b-0 md:border-e"
          >
            <slot name="navigation" />
          </div>
          <div class="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
            <slot />
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DialogTrigger,
} from 'reka-ui';

import { useOverlayMotion } from '../motion';

const { title, closeLabel } = defineProps<{
  /** Names the overlay for screen readers and shows in its header. */
  title: string;
  /** The close button's accessible name. A phone has no Esc key, so the button always shows. */
  closeLabel: string;
}>();

defineSlots<{
  /**
   * The control that opens the overlay. Optional: on close, Reka returns focus to whatever had focus
   * when the overlay opened, so an overlay opened through `v-model:open` works too.
   */
  trigger?: () => unknown;
  /** The overlay's own navigation, beside the content on wide screens and above it on phones. */
  navigation?: () => unknown;
  default?: () => unknown;
}>();

const open = defineModel<boolean>('open', { default: false });
const animate = useOverlayMotion();
</script>
