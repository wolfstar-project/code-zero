<template>
  <img
    v-if="src && !failed"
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
import { computed, ref } from 'vue';

const { name, src, locale } = defineProps<{
  /** The person's display name. It is the image's alternative text and the source of the initials. */
  name: string;
  /** The picture. Without it, or if it fails to load, the avatar shows the initials of `name`. */
  src?: string;
  /**
   * The page's locale, for upper-casing the initials. Pass it so the server and the browser agree
   * on letters such as the Turkish `i`.
   */
  locale?: string;
}>();

const failed = ref(false);

/** The first letter of the first and last words: `Ren Ito` is `RI`, `ren` is `R`. */
const initials = computed(() => {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  const first = words[0];
  const last = words.length > 1 ? words.at(-1) : undefined;
  return [first, last]
    .map((word) => (word ? (Array.from(word)[0] ?? '') : ''))
    .join('')
    .toLocaleUpperCase(locale);
});
</script>
