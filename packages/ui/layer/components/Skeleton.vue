<template>
  <div aria-hidden="true" class="rounded-md bg-raised" :class="animate && 'animate-pulse'" />
</template>

<script setup lang="ts">
import { useOverlayMotion } from '../motion';

// A placeholder block. The caller sets its size with classes, and marks the loading region with
// `aria-busy`, because the skeleton itself is hidden from assistive technology. Under reduced
// motion it does not pulse.
const animate = useOverlayMotion();
</script>
