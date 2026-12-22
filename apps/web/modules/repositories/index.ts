import { addComponentsDir, addImportsDir, createResolver, defineNuxtModule } from 'nuxt/kit';

/**
 * Registers `repositories/components` and `repositories/composables`. Prefixed like the audit
 * module: `Table` and `Chooser` are generic names that would collide with the next feature.
 */
export default defineNuxtModule({
  meta: {
    name: 'dashboard-repositories',
  },
  setup() {
    const resolver = createResolver(import.meta.url);

    addComponentsDir({ path: resolver.resolve('./components'), prefix: 'Repositories' });
    addImportsDir(resolver.resolve('./composables'));
  },
});
