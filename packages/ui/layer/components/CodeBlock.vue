<template>
  <pre
    class="m-0 overflow-x-auto rounded-md border border-line bg-panel p-3 font-mono text-xs text-ink"
  ><code><slot /></code></pre>
</template>

<script setup lang="ts">
defineSlots<{
  /** The code, as text. Whitespace is kept. */
  default: () => unknown;
}>();
</script>
