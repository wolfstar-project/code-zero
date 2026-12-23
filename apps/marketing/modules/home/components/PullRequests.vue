<template>
  <section id="pull-requests" class="scroll-mt-20">
    <div class="shell">
      <div class="section-y border-t border-line">
        <div class="grid gap-4 lg:grid-cols-[1fr_2fr] lg:gap-12">
          <h2 class="m-0 max-w-2xl text-headline font-700 tracking-tight">
            {{ $t('marketing.pullRequests.title') }}
          </h2>
          <div class="max-w-2xl">
            <p class="m-0 lede">{{ $t('marketing.pullRequests.body') }}</p>
            <NuxtLink
              class="mt-2 min-h-11 inline-flex items-center btn-link underline underline-offset-2"
              :to="links.deployment"
              external
              target="_blank"
              rel="noreferrer"
            >
              {{ $t('marketing.pullRequests.deploy') }}
            </NuxtLink>
          </div>
        </div>

        <!-- Of the two schemes, the lazy image that is not displayed makes no request. -->
        <div class="mt-10 overflow-hidden border border-line rounded-[10px] shadow-xl">
          <picture v-for="scheme in schemes" :key="scheme">
            <!-- A phone gets its own capture, so the text of the Task page stays readable. -->
            <source
              media="(max-width: 639px)"
              :srcset="`/images/task-page-phone-${scheme}.png`"
              width="390"
              height="540"
            />
            <img
              :class="`shot shot-${scheme}`"
              :src="`/images/task-page-${scheme}.png`"
              :alt="$t('marketing.pullRequests.alt')"
              width="1200"
              height="750"
              loading="lazy"
              decoding="async"
            />
          </picture>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
const schemes = ['light', 'dark'] as const;
</script>

<style scoped>
.shot {
  display: block;
  inline-size: 100%;
  block-size: auto;
}

/* The page's own scheme, which the colour button sets. It can differ from the device's. */
.shot-dark,
[data-theme='dark'] .shot-light {
  display: none;
}

[data-theme='dark'] .shot-dark {
  display: block;
}

/* Without scripts nothing sets the attribute, and the page follows the device. So does the image. */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) .shot-light {
    display: none;
  }

  :root:not([data-theme]) .shot-dark {
    display: block;
  }
}
</style>
