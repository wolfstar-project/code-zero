<template>
  <section class="pt-12 pb-16 sm:pt-16 sm:pb-24">
    <div class="shell">
      <!-- A row that wraps: a longer translation then moves the text below the headline, and each
           sentence keeps one row. -->
      <div
        class="flex flex-col gap-6 lg:flex-row lg:flex-wrap lg:items-start lg:justify-between lg:gap-x-12"
      >
        <h1 class="m-0 min-w-0 text-display font-600 tracking-[-0.045em]">
          <span class="block">{{ $t('marketing.hero.titleFirst') }}</span
          >{{ ' ' }}<span class="block">{{ $t('marketing.hero.titleSecond') }}</span>
        </h1>

        <div class="min-w-0 max-w-xl lg:max-w-[27rem] lg:flex-1 lg:basis-72 lg:pt-3">
          <p class="m-0 lede">
            <InlineCode :text="$t('marketing.hero.subtitle')" />
          </p>
          <div class="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <HomeStartLink variant="primary" />
            <NuxtLink
              class="btn btn-subtle"
              :to="links.docs"
              external
              target="_blank"
              rel="noreferrer"
            >
              {{ $t('marketing.hero.docs') }}
            </NuxtLink>
          </div>
        </div>
      </div>

      <HomeClaims class="mt-10" />
    </div>
  </section>
</template>
