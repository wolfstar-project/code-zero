<!--
  A placeholder block. The caller sets its size with classes, and marks the loading region with
  `aria-busy`, because the skeleton itself is hidden from assistive technology. The pulse sits
  behind `prefers-reduced-motion: no-preference` in CSS, so the server and the client render the
  same markup and a reduced-motion device never sees it pulse.
-->
<template>
  <div aria-hidden="true" class="rounded-md bg-raised motion-safe:animate-pulse" />
</template>
