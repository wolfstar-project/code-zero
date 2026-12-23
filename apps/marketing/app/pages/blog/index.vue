<template>
  <div class="section-y">
    <div class="shell grid gap-10 lg:grid-cols-[1fr_2fr] lg:items-start lg:gap-12">
      <div class="min-w-0 max-w-2xl">
        <h1 class="m-0 text-headline font-700 tracking-tight">
          {{ $t('marketing.pages.blog.heading') }}
        </h1>
        <p class="m-0 mt-4 lede">{{ $t('marketing.pages.blog.subtitle') }}</p>
      </div>

      <div class="min-w-0">
        <div v-if="tags.length > 0" class="mb-6 flex flex-wrap items-center gap-2">
          <button
            v-for="option in ['all', ...tags]"
            :key="option"
            class="h-11 cursor-pointer rounded-md border px-4 text-base font-650 transition"
            :class="
              activeTag === option
                ? 'border-ink bg-raised text-ink'
                : 'border-line-strong bg-transparent text-muted hover:text-ink'
            "
            type="button"
            :aria-pressed="activeTag === option"
            @click="activeTag = option"
          >
            {{ option === 'all' ? $t('marketing.pages.blog.allTag') : option }}
          </button>
        </div>

        <p v-if="posts && posts.length === 0" class="m-0 text-muted">
          {{ $t('marketing.pages.blog.empty') }}
        </p>
        <ul v-else class="m-0 list-none border-t border-line ps-0">
          <BlogPostCard v-for="post in filteredPosts" :key="post.path" :post="post" />
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
const { t } = useI18n();

const { data: posts } = await useAsyncData('blog-index', () =>
  queryCollection('blog').order('date', 'DESC').all(),
);

const tags = computed(() => [...new Set((posts.value ?? []).map((post) => post.tag))].toSorted());
const activeTag = ref('all');

const filteredPosts = computed(() =>
  (posts.value ?? []).filter((post) => activeTag.value === 'all' || post.tag === activeTag.value),
);

useSeoMeta({
  title: () => t('marketing.pages.blog.title'),
  description: () => t('marketing.pages.blog.description'),
  ogTitle: () => t('marketing.pages.blog.title'),
  ogDescription: () => t('marketing.pages.blog.description'),
});
</script>
