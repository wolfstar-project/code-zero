<template>
  <pre
    class="m-0 overflow-x-auto rounded-md border border-line bg-panel p-3 font-mono text-xs text-ink"
  ><code><slot /></code></pre>
</template>

<script setup lang="ts">
defineSlots<{
  /**
   * The code, as one interpolated string: `{{ code }}`. Its whitespace is kept. Literal text in the
   * caller's template is not: the Vue compiler condenses it, and a multi-line literal loses its
   * line breaks.
   */
  default: () => unknown;
}>();
</script>
