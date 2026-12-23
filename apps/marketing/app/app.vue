<template>
  <NuxtRouteAnnouncer />
  <NuxtLoadingIndicator color="var(--cz-ink)" />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>

<script setup lang="ts">
import sansLatin from '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2?url';

const { t } = useI18n();

// `<html lang>`, `<html dir>`, the `hreflang` alternates for every locale, and the `og:locale`
// pair. Emitting these by hand is what makes a translated route indexable as its own document
// rather than as a duplicate of the default locale, so it is delegated to the module that knows
// the full route table.
const localeHead = useLocaleHead({ dir: true, lang: true, seo: true });

useHead(() => ({
  // The suffix every page title carries, so each page only declares its own name. Pages without a
  // title (there should be none) fall back to the bare app name rather than a dangling separator.
  titleTemplate: (title) => (title ? `${title} · ${site.name}` : site.name),
  htmlAttrs: localeHead.value.htmlAttrs,
  // Every page sets the sans above the fold. Preloading it starts the download with the stylesheet,
  // not after it, so the swap happens before first paint and shifts nothing. Vite emits the same
  // hashed file that `tokens.css` references. The home page adds the mono preload.
  link: [
    { rel: 'preload', as: 'font', type: 'font/woff2', href: sansLatin, crossorigin: '' },
    ...localeHead.value.link,
  ],
  meta: localeHead.value.meta,
}));

// Site-wide defaults. Pages override `title` and `description` with their own; anything a page
// does not set is inherited from here, which is what keeps every route shareable.
useSeoMeta({
  ogSiteName: site.name,
  ogType: 'website',
  // Social sites do not draw SVG. `scripts/render-share-image.ts` writes this file.
  ogImage: '/og-image.png',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: () => t('marketing.shareImage.alt'),
  twitterCard: 'summary_large_image',
  description: () => t('marketing.pages.home.description'),
});
</script>
