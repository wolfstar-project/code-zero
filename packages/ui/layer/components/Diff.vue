<template>
  <!-- A code box in the tab order draws its focus outline outside itself, so then the figure does
       not clip. -->
  <figure
    class="m-0 min-w-0 rounded-md border border-line"
    :class="[SURFACES[size], !scrollLabel && 'overflow-hidden']"
  >
    <figcaption
      v-if="file"
      class="border-b border-line px-3 py-1.5 font-mono text-muted font-500"
      :class="CAPTIONS[size]"
    >
      {{ file }}
    </figcaption>
    <!-- A named box scrolls with the keyboard. -->
    <div
      class="overflow-x-auto py-1 font-mono text-ink"
      :class="SIZES[size]"
      :role="scrollLabel ? 'region' : undefined"
      :aria-label="scrollLabel"
      :tabindex="scrollLabel ? 0 : undefined"
    >
      <!-- As wide as the longest line, so a row's tint and mark reach the end of a sideways
           scroll. -->
      <div class="w-max min-w-full">
        <div
          v-for="(line, index) in lines"
          :key="index"
          data-line
          :data-old-line="line.oldLine"
          :data-cited="isCited(line) || undefined"
          class="flex whitespace-pre"
          :class="[insetClass(line), LINES[line._tag].row]"
        >
          <span v-if="cited && isCited(line)" class="sr-only select-none">{{ cited.label }} </span>
          <template v-if="numbered">
            <span
              v-if="numbers === 'both'"
              data-gutter-old
              aria-hidden="true"
              class="w-[4ch] shrink-0 select-none pr-2 text-right text-muted"
              >{{ line.oldLine }}</span
            >
            <span
              data-gutter-new
              aria-hidden="true"
              class="w-[4ch] shrink-0 select-none pr-2 text-right text-muted"
              >{{ line.newLine }}</span
            >
          </template>
          <span class="w-3 shrink-0 select-none" :class="LINES[line._tag].marker">{{
            LINES[line._tag].symbol
          }}</span>
          <span>{{ line.text }}</span>
        </div>
      </div>
    </div>
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import type { DiffLine } from '../types';

const {
  lines,
  file,
  cited,
  numbers = 'both',
  size = 'sm',
  scrollLabel,
} = defineProps<{
  lines: readonly DiffLine[];
  /** The changed file's path, shown as the caption. */
  file?: string;
  /** New line numbers to mark. `label` is read before the line, so the mark is not only visual. */
  cited?: { readonly lines: readonly number[]; readonly label: string };
  /** `new` shows one number column, for a text that says "line 115". Default `both`. */
  numbers?: 'both' | 'new';
  /** `md` is 14 px with taller lines on `canvas`, for marketing. Default `sm`. */
  size?: 'sm' | 'md';
  /** Names the code box and puts it in the tab order, so the keyboard can scroll it. */
  scrollLabel?: string;
}>();

// A gutter shows only when a caller numbered at least one line, so a plain list of lines looks as before.
const numbered = computed(() =>
  lines.some((line) => line.oldLine !== undefined || line.newLine !== undefined),
);

const citedLines = computed(() => new Set(cited?.lines));

// A removed line has no new number, so it is never cited. The label is `select-none`, so a copy of
// the code leaves it out.
function isCited(line: DiffLine): boolean {
  return line.newLine !== undefined && citedLines.value.has(line.newLine);
}

// The mark is a border, because forced colours drop a shadow. They also paint a transparent border,
// so the other rows of a citing diff take the same width as padding and no text moves. A cited
// row is `relative`, so its screen reader label stays inside the scrolling box.
function insetClass(line: DiffLine): string {
  if (!cited) return 'px-3';
  if (isCited(line)) return 'relative px-3 border-s-3 border-ink';
  return 'pe-3 ps-[calc(var(--spacing)*3+3px)]';
}

const SIZES = { sm: 'text-xs', md: 'text-sm leading-[1.75]' };
const SURFACES = { sm: 'bg-panel', md: 'bg-canvas' };
const CAPTIONS = { sm: 'text-3xs', md: 'text-sm' };

// The marker is text, so the meaning does not depend on colour. Each marker ends with a space that
// separates it from the line; the tint only repeats what the marker says.
const LINES: Record<DiffLine['_tag'], { symbol: string; row: string; marker: string }> = {
  context: { symbol: '  ', row: '', marker: 'text-muted' },
  added: { symbol: '+ ', row: 'bg-ok/12', marker: 'text-ok' },
  removed: { symbol: '- ', row: 'bg-danger/12', marker: 'text-danger' },
};
</script>
