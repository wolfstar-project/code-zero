<template>
  <article class="section-y">
    <div class="shell grid gap-10 lg:grid-cols-[1fr_2fr] lg:items-start lg:gap-12">
      <header class="min-w-0 max-w-2xl">
        <div v-if="$slots.before" class="mb-4">
          <slot name="before" />
        </div>

        <p class="m-0 flex flex-wrap items-center gap-x-3 text-muted">
          <time :datetime="post.date">{{ formattedDate }}</time>
          <span>{{ post.tag }}</span>
        </p>

        <h1 class="m-0 mt-3 text-headline font-700 tracking-tight">{{ post.title }}</h1>

        <p class="m-0 mt-4">{{ post.author }}</p>
      </header>

      <div class="prose min-w-0 max-w-2xl border-t border-line pt-6 leading-relaxed">
        <ContentRenderer :value="post" />
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
const { post } = defineProps<{
  post: {
    title: string;
    description: string;
    date: string;
    author: string;
    tag: string;
  };
}>();

const dateFormatter = useDateFormatter({
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});
const formattedDate = computed(() => dateFormatter.value.format(new Date(post.date)));
</script>
