import { usePreferredReducedMotion } from '@vueuse/core';
import { computed, type ComputedRef } from 'vue';

/**
 * Whether an overlay may animate as it opens. `tokens.css` already shortens every transition under
 * `prefers-reduced-motion: reduce`; overlays also drop their motion classes, so a menu or a dialog
 * opens with no animation at all and the choice shows in the markup.
 *
 * The classes stay in each template: the app's UnoCSS scan reads `.vue` files only.
 */
export function useOverlayMotion(): ComputedRef<boolean> {
  const preference = usePreferredReducedMotion();
  return computed(() => preference.value !== 'reduce');
}
