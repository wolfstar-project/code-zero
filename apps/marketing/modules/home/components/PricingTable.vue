<template>
  <section id="pricing" class="section-y scroll-mt-20">
    <div class="shell">
      <div class="max-w-2xl">
        <h2 class="m-0 text-headline font-750 tracking-tight">
          {{ $t('marketing.pricing.title') }}
        </h2>
        <p class="m-0 mt-4 lede">{{ $t('marketing.pricing.subtitle') }}</p>
      </div>

      <div class="mt-10 grid gap-4 lg:grid-cols-2">
        <article
          v-for="plan in pricingPlans"
          :key="plan.id"
          class="panel flex flex-col border-accent/45 bg-accent/4 p-6"
        >
          <h3 class="m-0 text-base font-700">
            {{ $t(`marketing.pricing.plans.${plan.id}.name`) }}
          </h3>

          <p class="m-0 mt-2 min-h-10 text-sm text-muted leading-relaxed">
            {{ $t(`marketing.pricing.plans.${plan.id}.description`) }}
          </p>

          <p class="m-0 mt-6 text-3xl font-750 tracking-tight">
            {{ $t(`marketing.pricing.plans.${plan.id}.price`) }}
          </p>

          <ul class="m-0 mt-6 flex flex-1 list-none flex-col gap-2.5 ps-0">
            <li
              v-for="feature in plan.features"
              :key="feature"
              class="flex items-start gap-2 text-sm text-muted"
            >
              <Icon
                aria-hidden="true"
                class="mt-0.5 h-4 w-4 shrink-0 text-accent"
                name="lucide:check"
              />
              {{ $t(`marketing.pricing.plans.${plan.id}.features.${feature}`) }}
            </li>
          </ul>

          <NuxtLink
            class="btn btn-accent mt-8 w-full"
            :to="links.installation"
            external
            target="_blank"
            rel="noreferrer"
          >
            {{ $t(`marketing.pricing.plans.${plan.id}.cta`) }}
          </NuxtLink>
        </article>

        <!-- Not a Plan: nothing to buy, so no price and no feature list. -->
        <aside class="panel flex flex-col p-6" aria-labelledby="managed-cloud-title">
          <div class="flex items-center justify-between gap-3">
            <h3 id="managed-cloud-title" class="m-0 text-base font-700">
              {{ $t('marketing.pricing.managedCloud.name') }}
            </h3>
            <span
              class="border border-line bg-raised px-2 py-0.5 text-3xs text-muted font-700 tracking-wider uppercase"
            >
              {{ $t('marketing.pricing.managedCloud.status') }}
            </span>
          </div>

          <p class="m-0 mt-2 flex-1 text-sm text-muted leading-relaxed">
            {{ $t('marketing.pricing.managedCloud.body') }}
          </p>

          <NuxtLink
            class="btn btn-subtle mt-8 w-full"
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
  </section>
</template>

<script setup lang="ts">
import { pricingPlans } from '~~/config/content.js';
</script>
