<script setup lang="ts">
defineProps<{
  class?: string;
}>();

// The header and the footer both render the mark, so each instance needs its own mask id.
const maskId = `cz-square-cut-${useId()}`;
</script>

<template>
  <svg
    aria-hidden="true"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 512 512"
    width="512"
    height="512"
    :class="class"
  >
    <title>{{ site.name }}</title>
    <g class="cz">
      <defs>
        <mask :id="maskId">
          <rect width="512" height="512" fill="#fff" />
          <g
            fill="none"
            stroke="#000"
            stroke-linecap="square"
            stroke-linejoin="miter"
            stroke-width="52"
          >
            <path d="M136 90H90v332h46" />
            <g transform="matrix(-1 0 0 1 512 0)">
              <path d="M136 90H90v332h46" />
            </g>
            <rect x="198" y="166" width="116" height="180" rx="44" />
          </g>
        </mask>
      </defs>
      <rect width="512" height="512" rx="96" fill="currentColor" :mask="`url(#${maskId})`" />
    </g>
  </svg>
</template>

<style>
/* The tile is `ink`, so the mark follows the scheme through the shared tokens. */
.cz {
  color: var(--cz-ink);
}
</style>
