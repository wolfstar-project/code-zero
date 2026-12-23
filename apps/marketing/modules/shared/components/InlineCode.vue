<template>
  <template v-for="(part, index) in parts" :key="index">
    <code v-if="part._tag === 'code'" class="font-mono">{{ part.value }}</code>
    <template v-else>{{ part.value }}</template>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const { text } = defineProps<{
  /** A translated message. Text between backticks is set as code. */
  text: string;
}>();

const parts = computed(() => inlineParts(text));
</script>
