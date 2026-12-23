<template>
  <div class="max-w-4xl w-full p-4 sm:p-6">
    <p
      v-if="error && organizationsRead !== 'failed'"
      class="m-0 mb-4 border border-line bg-raised p-3 text-xs text-ink"
      role="alert"
    >
      {{ $t(error) }}
    </p>
    <!-- Keyed by the Organization: nothing reported for one is shown against another. -->
    <OrganizationsGeneral :key="activeOrganization?.id" />
  </div>
</template>

<script setup lang="ts">
const { activeOrganization, error, organizationsRead, refresh } = useOrganizations();

onMounted(() => {
  void refresh();
});
</script>
