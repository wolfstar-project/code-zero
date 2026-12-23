<template>
  <div class="max-w-4xl w-full p-4 sm:p-6">
    <p class="m-0 text-xs text-muted">{{ $t('organizations.subtitle') }}</p>

    <p
      v-if="error && organizationsRead !== 'failed'"
      class="m-0 mt-4 border border-line bg-raised p-3 text-xs text-ink"
      role="alert"
    >
      {{ $t(error) }}
    </p>

    <template v-if="activeOrganization">
      <!-- Keyed by the Organization: nothing typed, asked or reported for one outlives a
           switch. -->
      <div class="mt-8">
        <OrganizationsMemberList
          :key="activeOrganization.id"
          :invitable="capabilities.organizationInvitations"
        />
      </div>
      <!-- Organization invitations travel through enrollment invites, so the form is offered only
           where the deployment serves them; the server refuses them everywhere else regardless. -->
      <div v-if="capabilities.organizationInvitations" class="mt-8">
        <OrganizationsInviteForm :key="activeOrganization.id" />
      </div>
    </template>

    <div v-else class="mt-8">
      <OrganizationsReadStatus>
        <p class="m-0 text-xs text-muted">{{ $t('organizations.noneSelected') }}</p>
      </OrganizationsReadStatus>
    </div>
  </div>
</template>

<script setup lang="ts">
const { activeOrganization, error, organizationsRead, refresh } = useOrganizations();
const capabilities = await useAuthCapabilities();

onMounted(() => {
  void refresh();
});
</script>
