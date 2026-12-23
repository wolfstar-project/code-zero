<!-- The only place that knows where "Run your first review" leads. -->
<template>
  <NuxtLink class="btn" :class="variant === 'primary' ? 'btn-primary' : 'btn-subtle'" :to="to">
    {{ $t('marketing.start.action') }}
  </NuxtLink>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { homeAnchor } from '~~/modules/shared/utils/site-navigation';

const { variant } = defineProps<{
  /** `primary` is the one solid action of its screen. */
  variant: 'primary' | 'secondary';
}>();

const localePath = useLocalePath();
const to = computed(() => homeAnchor((path) => localePath({ path }), 'install'));
</script>
