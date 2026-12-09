<template>
  <p
    :aria-label="$t('dashboard.inbox.facts.aria')"
    class="m-0 hidden items-center gap-4 font-mono text-3xs text-muted lg:flex"
  >
    <span>{{ $t('dashboard.inbox.facts.running', { count: overview.active }) }}</span>
    <span>{{ $t('dashboard.inbox.facts.queued', { count: overview.queued }) }}</span>
    <!-- The day is the viewer's, so the server cannot render it: it would hydrate to another. -->
    <ClientOnly>
      <span>{{ $t('dashboard.inbox.facts.tokens', { count: tokens }) }}</span>
      <span class="text-ink">{{ $t('dashboard.inbox.facts.spend', { cost }) }}</span>
    </ClientOnly>
  </p>
</template>

<script setup lang="ts">
import type { DashboardOverview } from '@code-zero/api';
import { useNow } from '@vueuse/core';
import { todayUsage } from '~~/modules/dashboard/utils/task-view';

/** Running and queued counts, and the tokens and spend of the viewer's day. */
const { overview } = defineProps<{ overview: DashboardOverview }>();

const { locale } = useI18n();
const now = useNow({ interval: 60_000 });

const usage = computed(() => todayUsage(overview.tasks, now.value));
const tokens = computed(() =>
  new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 2 }).format(
    usage.value.tokens,
  ),
);
const cost = computed(() =>
  new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'USD' }).format(
    usage.value.costUsd,
  ),
);
</script>
