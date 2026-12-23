<!-- The only place that knows where "Run your first review" leads. -->
<template>
  <NuxtLink
    class="btn"
    :class="variant === 'primary' ? 'btn-primary' : 'btn-subtle'"
    :to="links.installation"
    external
    target="_blank"
    rel="noreferrer"
  >
    {{ $t('marketing.start.action') }}
  </NuxtLink>
</template>

<script setup lang="ts">
const { variant } = defineProps<{
  /** `primary` is the one solid action of its screen. */
  variant: 'primary' | 'secondary';
}>();
</script>
