<template>
  <AppListStatus
    :pending="organizationsRead === 'pending'"
    :failed="organizationsRead === 'failed'"
    :pending-label="$t('organizations.readStatus.loading')"
    :failed-label="$t('organizations.readStatus.failed')"
    @retry="refresh()"
  />
  <slot v-if="organizationsRead === 'loaded'" />
</template>

<script setup lang="ts">
/**
 * What a page shows while there is no active Organization. The slot says that there is none, so it
 * renders only once the read answered; until then, or after a failed read, the page says that.
 */
const { organizationsRead, refresh } = useOrganizations();
</script>
