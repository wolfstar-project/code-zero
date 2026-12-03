<script setup>
/**
 * Call-to-action wrapping Maizzle's bulletproof `<Button>`, which emits the Outlook `<i>`
 * spacers — the padding and `mso-*` defaults are left untouched so those stay calibrated.
 *
 * API: `href` (required), `variant` — `'solid'` (default) or `'outline'`. Default slot is the label.
 *
 * Named `ActionButton` rather than `Button`: a component file called `Button.vue` resolves the
 * `<Button>` tag in its own template to itself (Vue's filename-inferred self-reference), which
 * recurses until the stack overflows.
 *
 * Solid is the web's `btn-primary`: an `ink` fill with `canvas` text, which inverts per scheme.
 * Outline is `btn-subtle`: a `line-strong` border with `ink` text. Neither uses `accent`, which
 * only marks something that waits for the reader (`packages/ui/DESIGN.md`).
 */
defineProps({
  href: { type: String, required: true },
  variant: { type: String, default: 'solid' },
});

const SOLID =
  'border border-[#16171A] border-solid bg-[#16171A] text-[#FBFBFA] dark:border-[#EDEDEE] dark:bg-[#EDEDEE] dark:text-[#101113]';

const OUTLINE =
  'border border-[#84868B] border-solid bg-transparent text-[#16171A] dark:border-[#696C72] dark:text-[#EDEDEE]';
</script>

<template>
  <Button
    :href="href"
    :variant="variant === 'outline' ? 'outline' : 'solid'"
    class="rounded-[6px] [font-family:'Schibsted_Grotesk',-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif] font-semibold"
    :class="variant === 'outline' ? OUTLINE : SOLID"
  >
    <slot />
  </Button>
</template>
