<template>
  <!--
    Says whether the page is following the control plane right now. Without it a stalled stream is
    indistinguishable from a quiet one. Nothing shows while the stream is still connecting, so a
    page load never flashes `Stale`. A dot alone on a phone, labelled from `sm`.
  -->
  <ClientOnly>
    <div
      v-if="state !== 'connecting'"
      class="h-8.5 flex items-center gap-2 sm:border sm:border-line sm:bg-raised sm:px-3"
      :aria-label="
        state === 'live' ? $t('dashboard.header.liveAria') : $t('dashboard.header.staleAria')
      "
      role="status"
    >
      <span
        aria-hidden="true"
        class="h-2 w-2 rounded-full sm:h-1.5 sm:w-1.5"
        :class="state === 'live' ? 'bg-ok' : 'bg-muted'"
      />
      <span class="label-upper max-sm:hidden">
        {{ state === 'live' ? $t('dashboard.header.live') : $t('dashboard.header.stale') }}
      </span>
    </div>
  </ClientOnly>
</template>

<script setup lang="ts">
defineProps<{ state: 'live' | 'stale' | 'connecting' }>();
</script>
