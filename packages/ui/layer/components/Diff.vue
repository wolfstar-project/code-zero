<template>
  <figure class="m-0 overflow-hidden rounded-md border border-line bg-panel">
    <figcaption
      v-if="file"
      class="border-b border-line px-3 py-1.5 font-mono text-3xs text-muted font-500"
    >
      {{ file }}
    </figcaption>
    <div class="overflow-x-auto py-1 font-mono text-xs text-ink">
      <div
        v-for="(line, index) in lines"
        :key="index"
        data-line
        :data-old-line="line.oldLine"
        class="flex whitespace-pre px-3"
        :class="LINES[line._tag].row"
      >
        <template v-if="numbered">
          <span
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
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import type { DiffLine } from '../types';

const { lines, file } = defineProps<{
  lines: readonly DiffLine[];
  /** The changed file's path, shown as the caption. */
  file?: string;
}>();

// A gutter shows only when a caller numbered at least one line, so a plain list of lines looks as before.
const numbered = computed(() =>
  lines.some((line) => line.oldLine !== undefined || line.newLine !== undefined),
);

// The marker is text, so the meaning does not depend on colour. Each marker ends with a space that
// separates it from the line; the tint only repeats what the marker says.
const LINES: Record<DiffLine['_tag'], { symbol: string; row: string; marker: string }> = {
  context: { symbol: '  ', row: '', marker: 'text-muted' },
  added: { symbol: '+ ', row: 'bg-ok/12', marker: 'text-ok' },
  removed: { symbol: '- ', row: 'bg-danger/12', marker: 'text-danger' },
};
</script>
