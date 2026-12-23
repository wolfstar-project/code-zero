<template>
  <div class="max-w-4xl w-full p-4 sm:p-6">
    <p
      v-if="error && organizationsRead !== 'failed'"
      class="m-0 mb-4 border border-line bg-raised p-3 text-xs text-ink"
      role="alert"
    >
      {{ $t(error) }}
    </p>

    <CzEmptyState
      v-if="!serviceOn"
      :title="$t('organizations.repositories.empty.noServiceTitle')"
      :body="$t('organizations.repositories.empty.noServiceBody')"
    >
      <template #action>
        <CzButton class="max-md:h-11" :to="SETUP_GUIDE_URL">
          {{ $t('organizations.repositories.empty.docs') }}
        </CzButton>
      </template>
    </CzEmptyState>

    <OrganizationsInstallations
      v-else-if="activeOrganization"
      :key="activeOrganization.id"
      :organization-id="activeOrganization.id"
    />

    <OrganizationsReadStatus v-else>
      <p class="m-0 text-xs text-muted">{{ $t('organizations.noneSelected') }}</p>
    </OrganizationsReadStatus>
  </div>
</template>

<script setup lang="ts">
import { SETUP_GUIDE_URL } from '~~/modules/repositories/utils/setup-guide';

const { activeOrganization, error, organizationsRead, refresh } = useOrganizations();
const capabilities = await useAuthCapabilities();
/** Installations need an Organization to belong to, so both capabilities must be on. */
const serviceOn = computed(
  () => capabilities.value.installations && capabilities.value.organizations,
);

onMounted(() => {
  if (serviceOn.value) void refresh();
});
</script>
