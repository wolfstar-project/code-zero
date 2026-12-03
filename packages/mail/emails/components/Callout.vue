<!--
  Emphasis panel: a `raised` fill and a 1px `line` border, inside the `panel` card.

  API: no props, one default slot. Attributes (including `class`) fall through to the root div.
  Neutral on purpose: `accent` only marks something that waits for the reader, and this panel
  holds facts (a code, an invitation's limits).
-->
<template>
  <div
    class="rounded-[6px] border border-[#E0E0E0] border-solid bg-[#E9E9E5] p-4 dark:border-[#262728] dark:bg-[#232428]"
  >
    <slot />
  </div>
</template>
