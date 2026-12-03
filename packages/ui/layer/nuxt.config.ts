import { fileURLToPath } from 'node:url';

// The shared component layer. Components are source, not a build: the consuming app compiles them,
// and its UnoCSS pipeline reads their classes as Vite compiles each `.vue` file. An app that
// renders no component compiles none, so it ships none of their CSS. Every component is
// auto-imported as `Cz<Name>` from a flat folder, so `components/Button.vue` is `<CzButton>`.
//
// A plain object, not `defineNuxtConfig`: `packages/ui` has no Nuxt dependency, and the apps that
// extend this layer already provide it.
export default {
  components: [
    {
      path: fileURLToPath(new URL('./components', import.meta.url)),
      prefix: 'Cz',
      pathPrefix: false,
    },
  ],
};
