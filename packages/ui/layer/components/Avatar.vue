<template>
  <img
    v-if="src && !failed"
    ref="image"
    :src="src"
    :alt="name"
    class="size-6 shrink-0 rounded-full border border-line object-cover"
    @error="failed = true"
  />
  <span
    v-else
    role="img"
    :aria-label="name"
    class="size-6 inline-grid shrink-0 place-items-center rounded-full border border-line bg-raised text-3xs text-ink font-650"
  >
    {{ initials }}
  </span>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue';

const { name, src, locale } = defineProps<{
  /** The person's display name. It is the image's alternative text and the source of the initials. */
  name: string;
  /** The picture. Without it, or if it fails to load, the avatar shows the initials of `name`. */
  src?: string;
  /**
   * The page's locale, for upper-casing the initials, for example `tr` for the Turkish `i`.
   * Without it the initials use locale-independent upper-casing, so the server and the browser
   * agree whatever their own locale is.
   */
  locale?: string;
}>();

/** Whether the current `src` failed to load. A new `src` gets a new try. */
const failed = ref(false);

// A server-rendered image can fail before hydration attaches `@error`, so the event never arrives.
// Such an image is complete with no width: a broken image, not one still loading.
const image = useTemplateRef<HTMLImageElement>('image');
onMounted(() => {
  const element = image.value;
  if (element?.complete && element.naturalWidth === 0) failed.value = true;
});
watch(
  () => src,
  () => {
    failed.value = false;
  },
);

const WHITESPACE = /\s+/u;

/** The first letter of the first and last words: `Ren Ito` is `RI`, `ren` is `R`. */
const initials = computed(() => {
  const words = name.trim().split(WHITESPACE).filter(Boolean);
  const first = words[0];
  const last = words.length > 1 ? words.at(-1) : undefined;
  const letters = [first, last].map((word) => (word ? ([...word][0] ?? '') : '')).join('');
  return locale ? letters.toLocaleUpperCase(locale) : letters.toUpperCase();
});
</script>
