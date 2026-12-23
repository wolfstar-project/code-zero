<template>
  <div class="section-y">
    <div class="shell grid gap-10 lg:grid-cols-[1fr_2fr] lg:items-start lg:gap-12">
      <div class="min-w-0 max-w-2xl">
        <h1 class="m-0 text-headline font-700 tracking-tight">{{ title }}</h1>
        <p class="m-0 mt-4 text-muted">
          {{ $t('marketing.legal.lastUpdated') }}:
          <time :datetime="lastUpdated">{{ lastUpdated }}</time>
        </p>
      </div>

      <div class="prose min-w-0 max-w-2xl border-t border-line pt-6 leading-relaxed">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  title: string;
  /** ISO 8601 date, from the document's own `lastUpdated` frontmatter. */
  lastUpdated: string;
}>();
</script>
