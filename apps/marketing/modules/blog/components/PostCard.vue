<template>
  <li class="border-b border-line py-8">
    <p class="m-0 flex flex-wrap items-center gap-x-3 text-muted">
      <time :datetime="post.date">{{ formattedDate }}</time>
      <span>{{ post.tag }}</span>
    </p>

    <h2 class="m-0 mt-2 text-xl font-700 tracking-tight">
      <NuxtLink class="transition hover:text-link" :to="postPath">
        {{ post.title }}
      </NuxtLink>
    </h2>

    <p class="m-0 mt-2 max-w-2xl text-muted leading-relaxed">{{ post.description }}</p>

    <div class="mt-3 flex flex-wrap items-center justify-between gap-x-4">
      <span>{{ post.author }}</span>
      <NuxtLink
        class="min-h-11 inline-flex items-center gap-1 text-link font-650 underline underline-offset-2"
        :to="postPath"
      >
        {{ $t('marketing.pages.blog.readMore') }}
        <span aria-hidden="true">→</span>
      </NuxtLink>
    </div>
  </li>
</template>

<script setup lang="ts">
const localePath = useLocalePath();

const { post } = defineProps<{
  post: {
    path: string;
    title: string;
    description: string;
    date: string;
    author: string;
    tag: string;
  };
}>();

// `post.path` comes straight from `@nuxt/content` (e.g. `/blog/foo`) with no locale prefix; under
// `prefix_except_default` an `it` visitor following it unresolved would land back on the English
// route and lose their locale.
const postPath = computed(() => localePath({ path: post.path }));
const dateFormatter = useDateFormatter({
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});
const formattedDate = computed(() => dateFormatter.value.format(new Date(post.date)));
</script>
