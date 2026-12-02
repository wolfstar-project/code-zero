<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <slot name="trigger" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :side="side"
        :side-offset="4"
        align="start"
        class="z-50 min-w-44 rounded-md border border-line-strong bg-raised p-1"
        :class="
          animate &&
          'transition-[opacity,transform] duration-150 ease-out starting:scale-98 starting:opacity-0'
        "
      >
        <template v-for="(item, index) in items" :key="index">
          <DropdownMenuSeparator v-if="item._tag === 'separator'" class="my-1 h-px bg-line" />
          <DropdownMenuItem v-else-if="item._tag === 'link'" as-child>
            <NuxtLink :to="item.to" :class="itemClass">{{ item.label }}</NuxtLink>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-else
            :class="[itemClass, item.danger ? 'text-danger' : 'text-ink']"
            @select="item.onSelect"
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

const itemClass =
  'h-8 flex cursor-default items-center rounded-md px-2 text-xs text-ink no-underline outline-none data-[highlighted]:bg-canvas';
</script>
