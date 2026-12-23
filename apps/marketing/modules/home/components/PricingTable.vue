<template>
  <section id="pricing" class="scroll-mt-20">
    <div class="shell">
      <!-- On the pricing page this is the first section, so no line separates it from a section
           above. -->
      <div
        class="section-y grid gap-10 lg:grid-cols-[1fr_2fr] lg:items-start lg:gap-12"
        :class="{ 'border-t border-line': headingLevel === 'h2' }"
      >
        <div class="max-w-2xl">
          <component :is="headingLevel" class="m-0 text-headline font-700 tracking-tight">
            {{ $t('marketing.pricing.title') }}
          </component>
          <p class="m-0 mt-4 lede">{{ $t('marketing.pricing.subtitle') }}</p>
        </div>

        <div
          class="min-w-0 grid overflow-hidden border border-line-strong rounded-md sm:grid-cols-[3fr_2fr]"
        >
          <article
            v-for="plan in pricingPlans"
            :key="plan.id"
            class="flex flex-col items-start p-6"
          >
            <component :is="partLevel" class="m-0 text-base font-700">
              {{ $t(`marketing.pricing.plans.${plan.id}.name`) }}
            </component>
            <p class="m-0 mt-2 text-3xl font-700 tracking-tight">
              {{ $t(`marketing.pricing.plans.${plan.id}.price`) }}
            </p>
            <p class="m-0 text-muted">
              {{ $t(`marketing.pricing.plans.${plan.id}.description`) }}
            </p>

            <ul class="m-0 mt-4 flex flex-1 list-none flex-col gap-2 ps-0">
              <li v-for="feature in plan.features" :key="feature" class="flex items-start gap-2">
                <Icon
                  aria-hidden="true"
                  class="mt-1 h-4 w-4 shrink-0 text-muted"
                  name="lucide:check"
                />
                {{ $t(`marketing.pricing.plans.${plan.id}.features.${feature}`) }}
              </li>
            </ul>

            <!-- Less side padding on a phone keeps the Italian label on one line at 320 px. -->
            <HomeStartLink class="mt-6 max-sm:w-full max-sm:px-2" variant="primary" />
          </article>

          <!-- Not a Plan: nothing to buy, so no price and no feature list. -->
          <aside
            class="flex flex-col items-start border-line bg-panel p-6 max-sm:border-t sm:border-s"
            aria-labelledby="managed-cloud-title"
          >
            <component :is="partLevel" id="managed-cloud-title" class="m-0 text-base font-700">
              {{ $t('marketing.pricing.managedCloud.name') }}
            </component>
            <p class="m-0 mt-2 text-muted">{{ $t('marketing.pricing.managedCloud.status') }}</p>
            <p class="m-0 mt-4 text-muted">
              {{ $t('marketing.pricing.managedCloud.description') }}
            </p>
            <p class="m-0 mt-4 flex-1">{{ $t('marketing.pricing.managedCloud.body') }}</p>

            <NuxtLink
              class="btn btn-subtle mt-6 max-sm:w-full"
              :to="links.discussions"
              external
              target="_blank"
              rel="noreferrer"
            >
              {{ $t('marketing.pricing.managedCloud.cta') }}
            </NuxtLink>
          </aside>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { pricingPlans } from '~~/config/content.js';

const { headingLevel } = defineProps<{
  /** `h1` when the title is the heading of the page. */
  headingLevel: 'h1' | 'h2';
}>();

const partLevel = computed(() => (headingLevel === 'h1' ? 'h2' : 'h3'));
</script>
