import { addComponentsDir, createResolver, defineNuxtModule } from 'nuxt/kit';

/**
 * Registers `account/components` as `Account*`: Profile, Security, Sessions and Preferences are
 * the sections of the user settings overlay. Prefixed because the bare names would collide with
 * the next feature module's. `utils/` is imported by name, like the settings module's.
 */
export default defineNuxtModule({
  meta: {
    name: 'dashboard-account',
  },
  setup() {
    const resolver = createResolver(import.meta.url);

    addComponentsDir({ path: resolver.resolve('./components'), prefix: 'Account' });
  },
});
