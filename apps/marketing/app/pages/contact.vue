<template>
  <div class="section-y">
    <div class="shell grid gap-10 lg:grid-cols-[1fr_2fr] lg:items-start lg:gap-12">
      <div class="min-w-0 max-w-2xl">
        <h1 class="m-0 text-headline font-700 tracking-tight">
          {{ $t('marketing.pages.contact.heading') }}
        </h1>
        <p class="m-0 mt-4 lede">{{ $t('marketing.pages.contact.body') }}</p>
      </div>

      <ContactChannels />
    </div>
  </div>
</template>

<script setup lang="ts">
const { t } = useI18n();

useSeoMeta({
  title: () => t('marketing.pages.contact.title'),
  description: () => t('marketing.pages.contact.description'),
  ogTitle: () => t('marketing.pages.contact.title'),
  ogDescription: () => t('marketing.pages.contact.description'),
});
</script>
