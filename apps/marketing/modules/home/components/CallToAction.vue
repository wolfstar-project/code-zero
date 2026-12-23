<template>
  <section id="closing" class="scroll-mt-20">
    <div class="shell">
      <div
        class="section-y flex flex-col items-start gap-6 border-t border-line lg:flex-row lg:items-end lg:justify-between lg:gap-12"
      >
        <div class="max-w-2xl">
          <h2 class="m-0 text-headline font-700 tracking-tight">{{ $t('marketing.cta.title') }}</h2>
          <p class="m-0 mt-4 lede">{{ $t('marketing.cta.subtitle') }}</p>
        </div>
        <!-- Bordered: the solid action of the pricing block is less than one screen above. -->
        <HomeStartLink class="shrink-0 max-sm:w-full" variant="secondary" />
      </div>
    </div>
  </section>
</template>
