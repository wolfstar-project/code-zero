<template>
  <DialogRoot v-model:open="open">
    <DialogTrigger v-if="$slots.trigger" as-child>
      <slot name="trigger" />
    </DialogTrigger>
    <DialogPortal>
      <DialogOverlay
        class="fixed inset-0 z-50 bg-scrim"
        :class="animate && 'transition-opacity duration-150 ease-out starting:opacity-0'"
      />
      <DialogContent
        class="fixed inset-0 z-50 m-auto h-fit max-h-[85vh] w-[min(32rem,calc(100%-2rem))] flex flex-col gap-4 overflow-y-auto rounded-md border border-line bg-canvas p-5 text-ink"
        :class="
          animate &&
          'transition-[opacity,transform] duration-150 ease-out starting:scale-98 starting:opacity-0'
        "
        v-bind="description ? {} : { 'aria-describedby': undefined }"
        @close-auto-focus="emit('closeAutoFocus', $event)"
      >
        <div class="flex items-start justify-between gap-4">
          <div class="flex flex-col gap-1">
            <DialogTitle class="m-0 text-sm font-700">{{ title }}</DialogTitle>
            <DialogDescription v-if="description" class="m-0 text-xs text-muted">
              {{ description }}
            </DialogDescription>
          </div>
          <DialogClose v-if="closeLabel" class="btn-icon shrink-0" :aria-label="closeLabel">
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
        </div>
        <slot :close="close" />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DialogTrigger,
} from 'reka-ui';

import { useOverlayMotion } from '../motion';

const { title, description, closeLabel } = defineProps<{
  /** Names the dialog for screen readers and shows as its heading. */
  title: string;
  description?: string;
  /** The close button's accessible name. Without it, no close button shows; Esc still closes. */
  closeLabel?: string;
}>();

defineSlots<{
  /**
   * The control that opens the dialog. Optional: on close, Reka returns focus to whatever had focus
   * when the dialog opened, so a dialog opened through `v-model:open` works too.
   */
  trigger?: () => unknown;
  /** The body. `close` shuts the dialog, for a cancel or done action. */
  default?: (scope: { close: () => void }) => unknown;
}>();

const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{
  /** Reka is about to give the focus back. `preventDefault` to place it elsewhere. */
  closeAutoFocus: [event: Event];
}>();
const animate = useOverlayMotion();

function close(): void {
  open.value = false;
}
</script>
