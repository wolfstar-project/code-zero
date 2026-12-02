<template>
  <NuxtLink
    v-if="to"
    :to="to"
    :class="classes"
    :aria-busy="loading || undefined"
    :aria-disabled="loading || undefined"
  >
    <slot />
  </NuxtLink>
  <button
    v-else
    type="button"
    :class="classes"
    :disabled="loading"
    :aria-busy="loading || undefined"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const {
  variant = 'secondary',
  size = 'sm',
  loading = false,
  to,
} = defineProps<{
  /** `primary` is the one solid ink action on a screen. `danger` is for destructive actions only. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** `sm` is the 34 px Dashboard control, `md` the 44 px control of sign-in and marketing. */
  size?: 'sm' | 'md';
  /** Disables the button and marks it busy while its action runs. */
  loading?: boolean;
  /** Renders a link to this route instead of a button. */
  to?: string;
}>();

const classes = computed(() => [
  'inline-flex items-center justify-center gap-2 rounded-md border font-650 no-underline disabled:cursor-wait disabled:opacity-60 aria-busy:cursor-wait aria-busy:opacity-60',
  size === 'md' ? 'h-11 px-5 text-sm' : 'h-8.5 px-3 text-xs',
  {
    primary: 'border-ink bg-ink text-canvas hover:bg-ink/88',
    secondary: 'border-line-strong bg-raised text-ink hover:border-muted',
    ghost: 'border-transparent bg-transparent text-ink hover:bg-raised',
    danger: 'border-danger bg-transparent text-danger hover:bg-raised',
  }[variant],
]);
</script>
