<template>
  <table :aria-label="label" class="w-full border-collapse text-xs text-ink">
    <thead>
      <tr>
        <th
          v-for="(column, columnIndex) in columns"
          :key="column.key"
          scope="col"
          class="sticky top-0 h-8 whitespace-nowrap border-b border-line bg-canvas px-3 text-3xs text-muted font-650"
          :class="[alignClass(column), columnIndex === 0 && 'border-s-2 border-s-transparent']"
        >
          {{ column.label }}
        </th>
      </tr>
    </thead>
    <tbody ref="body">
      <tr v-if="rows.length === 0">
        <td :colspan="columns.length" class="px-3">
          <slot name="empty" />
        </td>
      </tr>
      <tr
        v-for="(row, index) in rows"
        v-else
        :key="rowKey(row)"
        :tabindex="index === focusIndex ? 0 : -1"
        :aria-current="rowKey(row) === selected || undefined"
        class="h-9 cursor-default border-b border-line hover:bg-raised"
        :class="rowKey(row) === selected && 'bg-raised'"
        @focus="focusIndex = index"
        @click="onClick($event, row)"
        @keydown="onKeydown($event, index)"
      >
        <td
          v-for="(column, columnIndex) in columns"
          :key="column.key"
          class="whitespace-nowrap px-3"
          :class="[
            alignClass(column),
            columnIndex === 0 &&
              (rowKey(row) === selected
                ? 'border-s-2 border-s-ink'
                : 'border-s-2 border-s-transparent'),
          ]"
        >
          <slot :name="column.key" :row="row">{{ cellText(row, column.key) }}</slot>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<script setup lang="ts" generic="Row">
import { computed, ref, useTemplateRef } from 'vue';

import type { DataTableColumn } from '../types';

// Rows are a roving tab stop: Tab enters the table once, on the selected row or the first, and the
// arrow keys move between rows. Enter or a click activates a row and selects it.
const { columns, rows, rowKey, label } = defineProps<{
  columns: readonly DataTableColumn[];
  rows: readonly Row[];
  /** A stable, unique key per row. `v-model:selected` holds it. */
  rowKey: (row: Row) => string;
  /** The table's accessible name, in the page's language. */
  label: string;
}>();

const emit = defineEmits<{
  /** A row was opened with Enter or a click. */
  activate: [row: Row];
}>();

defineSlots<
  {
    /** Shown in place of the rows when there are none. */
    empty?: () => unknown;
  } & {
    /** One slot per column key renders that column's cell. Without it, the cell shows the value. */
    [key: string]: ((cell: { row: Row }) => unknown) | undefined;
  }
>();

const selected = defineModel<string>('selected');

const body = useTemplateRef<HTMLTableSectionElement>('body');

/** The row in the tab order. A selected row wins until focus moves. */
const movedIndex = ref<number>();
const focusIndex = computed({
  get: () => {
    const last = rows.length - 1;
    if (movedIndex.value !== undefined) return Math.min(movedIndex.value, last);
    const selectedIndex = rows.findIndex((row) => rowKey(row) === selected.value);
    return selectedIndex === -1 ? 0 : selectedIndex;
  },
  set: (index: number) => {
    movedIndex.value = index;
  },
});

function activate(row: Row): void {
  selected.value = rowKey(row);
  emit('activate', row);
}

/** Controls a cell may hold. A click on one belongs to that control, not to the row. */
const INTERACTIVE = 'a, button, input, select, textarea, summary, [role="button"]';

function onClick(event: MouseEvent, row: Row): void {
  const { target, currentTarget } = event;
  const control = target instanceof Element ? target.closest(INTERACTIVE) : null;
  if (control && currentTarget instanceof Element && currentTarget.contains(control)) return;
  activate(row);
}

function onKeydown(event: KeyboardEvent, index: number): void {
  // Keys pressed in a control inside a cell, such as a link, belong to that control.
  if (event.target !== event.currentTarget) return;
  if (event.key === 'Enter') {
    const row = rows[index];
    if (row === undefined) return;
    event.preventDefault();
    activate(row);
    return;
  }
  const last = rows.length - 1;
  const target = {
    ArrowDown: Math.min(index + 1, last),
    ArrowUp: Math.max(index - 1, 0),
    Home: 0,
    End: last,
  }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  focusIndex.value = target;
  const element = body.value?.children[target];
  if (element instanceof HTMLElement) element.focus();
}

function alignClass(column: DataTableColumn): string {
  return column.align === 'end' ? 'text-end' : 'text-start';
}

/** The default cell: the row's value under the column key, when it is text or a number. */
function cellText(row: Row, key: string): string {
  if (typeof row !== 'object' || row === null) return '';
  const value: unknown = Object.entries(row).find(([name]) => name === key)?.[1];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
</script>
