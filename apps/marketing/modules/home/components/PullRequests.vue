<template>
  <section id="pull-requests" class="section-y scroll-mt-20">
    <div class="shell">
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

      <!-- A browser fetches a lazy image a few screens ahead, so until the frame is near, a blank
           source stands in for the file. Without scripts the source does not apply. Of the two
           schemes, the one that is not displayed makes no request. -->
      <div ref="frame" class="mt-10 overflow-hidden border border-line rounded-[10px] shadow-xl">
        <picture v-for="scheme in schemes" :key="scheme">
          <source v-if="!near" media="(scripting: enabled)" :srcset="blank" />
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
  </section>
</template>

<script setup lang="ts">
const schemes = ['light', 'dark'] as const;
/** A transparent image of one pixel. */
const blank = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const frame = useTemplateRef<HTMLElement>('frame');
const near = ref(false);

let observer: IntersectionObserver | undefined;

onMounted(() => {
  if (frame.value === null) return;
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      near.value = true;
      observer?.disconnect();
    },
    { rootMargin: '200px' },
  );
  observer.observe(frame.value);
});

onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped>
.shot {
  display: block;
  inline-size: 100%;
  block-size: auto;
  /* The stand-in is square, so the ratio cannot come from the image. */
  aspect-ratio: 16 / 10;
}

/* The page's own scheme, which the colour button sets. It can differ from the device's. */
.shot-dark,
[data-theme='dark'] .shot-light {
  display: none;
}

[data-theme='dark'] .shot-dark {
  display: block;
}

/* A phone crops to the start of the page, so its text is not scaled down as far. The image is
   English in every locale, so the start is its left edge. */
@media (width < 640px) {
  .shot {
    aspect-ratio: 4 / 3;
    object-fit: cover;
    object-position: 0 0;
  }
}
</style>
