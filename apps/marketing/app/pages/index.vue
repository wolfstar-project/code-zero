<template>
  <div>
    <HomeHero />
    <div class="shell"><HomeClaims /></div>
    <HomeLogoCloud />
    <HomeFeatureGrid />
    <HomePricingTable />
    <HomeFaq />
    <HomeCallToAction />
  </div>
</template>

<script setup lang="ts">
import monoLatin from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';

const { t } = useI18n();

// The hero task log sets mono above the fold on this page only, so only this page preloads it.
// `app.vue` preloads the sans for every page.
useHead({
  link: [{ rel: 'preload', as: 'font', type: 'font/woff2', href: monoLatin, crossorigin: '' }],
});

// Getters rather than plain strings: the locale can change without a page reload, and
// `useSeoMeta` re-renders the tags when the reactive source does.
useSeoMeta({
  title: () => t('marketing.pages.home.title'),
  description: () => t('marketing.pages.home.description'),
  ogTitle: () => t('marketing.pages.home.title'),
  ogDescription: () => t('marketing.pages.home.description'),
});
</script>
