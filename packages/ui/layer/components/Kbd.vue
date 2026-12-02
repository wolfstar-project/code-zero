<template>
  <kbd
    class="h-5 min-w-5 inline-flex items-center justify-center rounded-md border border-line-strong bg-panel px-1 font-mono text-3xs text-muted font-500"
  >
    <slot />
  </kbd>
</template>

<script setup lang="ts">
defineSlots<{
  /** The key's name, for example `⌘` or `K`. */
  default: () => unknown;
}>();
</script>
