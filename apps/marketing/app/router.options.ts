import type { RouterConfig } from '@nuxt/schema';

// Only a jump to a section may move. A `scroll-behavior` in CSS would also animate every new page
// and every Back, and a `smooth` asked for by a script ignores the reduced motion setting.
export default {
  scrollBehaviorType:
    import.meta.client && window.matchMedia('(prefers-reduced-motion: no-preference)').matches
      ? 'smooth'
      : 'auto',
} satisfies RouterConfig;
