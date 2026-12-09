<template>
  <div class="mx-auto max-w-4xl w-full p-4 sm:p-6">
    <dl v-if="activeOrganization" class="m-0 grid gap-3 text-xs sm:grid-cols-[10rem_1fr]">
      <dt class="text-muted font-650">{{ $t('organizations.general.name') }}</dt>
      <dd class="m-0">{{ activeOrganization.name }}</dd>
      <dt class="text-muted font-650">{{ $t('organizations.general.slug') }}</dt>
      <dd class="m-0 font-mono">{{ activeOrganization.slug }}</dd>
    </dl>
    <p v-else class="m-0 text-xs text-muted">{{ $t('organizations.noneSelected') }}</p>
  </div>
</template>

<script setup lang="ts">
const { activeOrganization, refresh } = useOrganizations();

onMounted(() => {
  void refresh();
});
</script>
