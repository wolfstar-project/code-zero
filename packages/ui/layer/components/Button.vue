<template>
  <NuxtLink v-if="to && !loading" :to="to" :class="classes">
    <slot />
  </NuxtLink>
  <a v-else-if="to" :class="classes" role="link" aria-disabled="true" aria-busy="true">
    <slot />
  </a>
  <button
    v-else
    type="button"
    :class="classes"
    :disabled="loading || disabled"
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
  disabled = false,
  to,
} = defineProps<{
  /** `primary` is the one solid ink action on a screen. `danger` is for destructive actions only. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** `sm` is the 34 px Dashboard control, `md` the 44 px control of sign-in and marketing. */
  size?: 'sm' | 'md';
  /** Disables the button and marks it busy while its action runs. */
  loading?: boolean;
  /** Disables the button while its action is not available. A link ignores it. */
  disabled?: boolean;
  /** Renders a link to this route instead of a button. */
  to?: string;
}>();

// `btn-primary` and `btn-subtle` are the shortcuts of both apps. They bring each app's `btn`, so
// the size classes below override its height, padding and text size. Utilities come after
// shortcuts in the stylesheet, so they win.
//
// A link has no disabled state, so a loading link renders as `<a>` without an href: it cannot
// navigate, and `aria-disabled` says so. Only one cursor class renders at a time, so the app's
// `btn` cursor and the order of the variants cannot pick the wrong one.
const classes = computed(() => [
  'inline-flex items-center justify-center gap-2 rounded-md border font-650 no-underline',
  loading
    ? 'disabled:cursor-wait disabled:opacity-60 aria-busy:cursor-wait aria-busy:opacity-60'
    : 'disabled:cursor-not-allowed disabled:opacity-60',
  size === 'md' ? 'h-11 px-5 text-sm' : 'h-8.5 px-3 text-xs',
  {
    primary: 'btn-primary',
    secondary: 'btn-subtle',
    ghost: 'border-transparent bg-transparent text-ink hover:bg-raised',
    danger: 'border-danger bg-transparent text-danger hover:bg-raised',
  }[variant],
]);
</script>
