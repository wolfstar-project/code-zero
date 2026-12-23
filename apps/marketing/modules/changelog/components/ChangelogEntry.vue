<template>
  <li class="border-b border-line py-8">
    <p class="m-0 flex flex-wrap items-center gap-x-3 text-muted">
      <span class="font-mono text-ink">{{ entry.version }}</span>
      <time :datetime="entry.date">{{ formattedDate }}</time>
    </p>

    <h2 class="m-0 mt-2 text-xl font-700 tracking-tight">{{ entry.title }}</h2>

    <div class="prose mt-3 max-w-2xl leading-relaxed">
      <ContentRenderer :value="entry" />
    </div>
  </li>
</template>

<script setup lang="ts">
const { entry } = defineProps<{
  entry: {
    title: string;
    description: string;
    version: string;
    date: string;
  };
}>();

const dateFormatter = useDateFormatter({
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});
const formattedDate = computed(() => dateFormatter.value.format(new Date(entry.date)));
</script>
