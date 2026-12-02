import { fileURLToPath } from 'node:url';

import type { NuxtPage } from 'nuxt/schema';

/**
 * The development-only design page: every shared `Cz*` component in every variant and state, in
 * both schemes. A production build gets no route, so `/_design` answers 404 there and the page is
 * not bundled.
 *
 * The page sits outside `app/pages/` so Nuxt's own scan never finds it; this function is the only
 * way in.
 */
export function designRoutes(dev: boolean): NuxtPage[] {
  if (!dev) return [];
  return [
    {
      name: 'design',
      path: '/_design',
      file: fileURLToPath(new URL('../dev/pages/design.vue', import.meta.url)),
    },
  ];
}
