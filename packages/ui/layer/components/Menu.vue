<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger ref="trigger" as-child>
      <slot name="trigger" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :side="side"
        :side-offset="4"
        align="start"
        @close-auto-focus="runAfterClose"
        class="z-50 min-w-44 rounded-md border border-line bg-raised p-1"
        :class="
          animate &&
          'transition-[opacity,transform] duration-150 ease-out starting:scale-98 starting:opacity-0'
        "
      >
        <template v-for="(item, index) in items" :key="index">
          <DropdownMenuSeparator v-if="item._tag === 'separator'" class="my-1 h-px bg-line" />
          <DropdownMenuItem v-else-if="item._tag === 'link'" as-child>
            <NuxtLink :to="item.to" :class="[itemClass, 'text-ink']">{{ item.label }}</NuxtLink>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-else
            :class="[itemClass, item.danger ? 'text-danger' : 'text-ink']"
            @select="pending = item.onSelect"
          >
            {{ item.label }}
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui';
import { useTemplateRef, type ComponentPublicInstance } from 'vue';

import { useOverlayMotion } from '../motion';
import type { MenuItem } from '../types';

const { items, side = 'bottom' } = defineProps<{
  items: readonly MenuItem[];
  /** `top` opens the menu upward, for a trigger at the bottom of the screen. */
  side?: 'top' | 'bottom';
}>();

defineSlots<{
  /** The control that opens the menu. */
  trigger: () => unknown;
}>();

const animate = useOverlayMotion();

const trigger = useTemplateRef<ComponentPublicInstance>('trigger');
/** The chosen action. It runs once the menu has closed. */
let pending: (() => void) | undefined;

/**
 * Runs the chosen action after focus is back on the trigger. An action that opens a dialog then
 * sees the trigger as the focused element, and the dialog returns focus there when it closes.
 * Run earlier, the action would see the menu item, which the closing menu removes.
 */
function runAfterClose(event: Event): void {
  const action = pending;
  pending = undefined;
  if (!action) return;
  event.preventDefault();
  const element: unknown = trigger.value?.$el;
  if (element instanceof HTMLElement) element.focus();
  action();
}

// No text colour here: each item adds its own. With `text-ink` in the shared classes, a danger item
// would carry both colours and the stylesheet order, not the item, would pick one.
const itemClass =
  'h-8 flex cursor-default items-center rounded-md px-2 text-xs no-underline outline-none data-[highlighted]:bg-canvas';
</script>
