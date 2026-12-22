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

/**
 * The development-only Billing section, added as a child of the Organization page. There is no
 * billing code, so a production build gets no route and `/organization/billing` answers 404.
 */
export function organizationDevRoutes(dev: boolean): NuxtPage[] {
  if (!dev) return [];
  return [
    {
      name: 'organization-billing',
      path: 'billing',
      file: fileURLToPath(new URL('../dev/pages/billing.vue', import.meta.url)),
    },
  ];
}
