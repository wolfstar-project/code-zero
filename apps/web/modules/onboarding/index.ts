import { defineNuxtModule } from 'nuxt/kit';

/**
 * The GitHub App install callback. The page is in `app/pages/onboarding`; the query parsing lives
 * in `onboarding/utils`, a plain path import like the other modules' utils.
 */
export default defineNuxtModule({
  meta: {
    name: 'dashboard-onboarding',
  },
});
