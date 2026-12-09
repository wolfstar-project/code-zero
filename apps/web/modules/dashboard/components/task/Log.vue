<template>
  <section v-if="shown.length > 0" class="panel">
    <div class="section-title">
      <h2 class="m-0 text-xs font-650">{{ $t('dashboard.task.log.title') }}</h2>
      <span class="font-mono text-3xs text-muted">
        {{ $t('dashboard.task.log.count', { count: events.length }) }}
      </span>
    </div>
    <ol class="m-0 list-none p-0">
      <li
        v-for="(event, index) in shown"
        :key="`${event.timestamp}-${index}`"
        class="grid grid-cols-[auto_6rem_1fr] gap-x-3 px-4 py-1.5 text-xs max-md:grid-cols-[auto_1fr]"
      >
        <!-- The time zone is the viewer's, so the server cannot render it: it would hydrate to another. -->
        <ClientOnly>
          <span class="font-mono text-3xs text-muted">
            {{ new Date(event.timestamp).toLocaleTimeString(locale) }}
          </span>
          <template #fallback>
            <span class="font-mono text-3xs text-muted">&nbsp;</span>
          </template>
        </ClientOnly>
        <span class="font-mono text-3xs text-ink">{{ stateLabel(event.state) }}</span>
        <span class="min-w-0 text-muted max-md:col-span-2">{{ event.message }}</span>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import type { TaskEvent } from '@code-zero/shared';

const { events, limit } = defineProps<{
  events: readonly TaskEvent[];
  /** Keeps the newest events only. */
  limit?: number;
}>();

const { locale } = useI18n();
const stateLabel = useStateLabel();

const shown = computed(() => (limit === undefined ? events : events.slice(-limit)));
</script>
