<template>
  <section id="install" class="scroll-mt-20">
    <div class="shell">
      <div class="section-y border-t border-line">
        <div class="max-w-2xl">
          <h2 class="m-0 text-headline font-700 tracking-tight">
            {{ $t('marketing.install.title') }}
          </h2>
          <p class="m-0 mt-4 lede">{{ $t('marketing.install.subtitle') }}</p>
        </div>

        <div class="mt-10 grid gap-10 lg:grid-cols-[2fr_1fr] lg:items-start lg:gap-12">
          <!-- Safari drops the list role with the markers, so it is written out. -->
          <ol role="list" class="m-0 min-w-0 flex list-none flex-col gap-10 ps-0">
            <li v-for="(step, index) in installSteps" :key="step.id" class="min-w-0">
              <h3 class="m-0 flex gap-3 text-lg font-700">
                <!-- The list already counts for a screen reader. -->
                <span aria-hidden="true" class="font-mono text-muted">{{ index + 1 }}</span>
                {{ $t(`marketing.install.steps.${step.id}.title`) }}
              </h3>
              <p class="m-0 mt-2 text-muted">
                <InlineCode :text="$t(`marketing.install.steps.${step.id}.body`)" />
              </p>
              <HomeCopyCommand class="mt-4" :command="step.command" :step="index + 1" />
              <NuxtLink
                v-if="step.id === 'key'"
                class="mt-2 min-h-11 inline-flex items-center btn-link underline underline-offset-2"
                :to="links.modelProviders"
                external
                target="_blank"
                rel="noreferrer"
              >
                {{ $t('marketing.install.steps.key.other') }}
              </NuxtLink>
            </li>
          </ol>

          <div class="min-w-0">
            <dl class="m-0 border-t border-line">
              <div v-for="fact in facts" :key="fact" class="border-b border-line py-3">
                <dt class="text-muted">{{ $t(`marketing.install.facts.${fact}.term`) }}</dt>
                <dd class="m-0 mt-1">{{ $t(`marketing.install.facts.${fact}.value`) }}</dd>
              </div>
            </dl>
            <NuxtLink
              class="mt-4 min-h-11 inline-flex items-center btn-link underline underline-offset-2"
              :to="links.installation"
              external
              target="_blank"
              rel="noreferrer"
            >
              {{ $t('marketing.install.guide') }}
            </NuxtLink>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { installSteps } from '~~/config/content.js';

const facts = ['need', 'read', 'write', 'licence'] as const;
</script>
