<template>
  <p v-if="pending" class="m-0 py-4 text-xs text-muted" role="status">{{ pendingLabel }}</p>
  <div v-else-if="failed" class="flex flex-wrap items-center gap-3" role="alert">
    <p class="m-0 text-xs text-danger">{{ failedLabel }}</p>
    <CzButton class="max-md:h-11" data-retry @click="$emit('retry')">
      {{ $t('common.retry') }}
    </CzButton>
  </div>
</template>

<script setup lang="ts">
/**
 * What a list page shows while its first read is in flight, and when that read failed: one line
 * either way, and on a failure a button that reads again. Shared so every list says it alike.
 */
defineProps<{
  /** The first read is in flight, so there are no rows yet. */
  pending: boolean;
  /** The read failed and there are no rows to show instead. */
  failed: boolean;
  pendingLabel: string;
  failedLabel: string;
}>();

defineEmits<{ retry: [] }>();
</script>
