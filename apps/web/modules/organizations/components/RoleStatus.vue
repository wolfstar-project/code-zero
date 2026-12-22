<template>
  <AppListStatus
    :pending="!activeMemberFailed"
    :failed="activeMemberFailed"
    :pending-label="$t('organizations.roleStatus.loading')"
    :failed-label="$t('organizations.roleStatus.failed')"
    @retry="refreshActiveMember()"
  />
</template>

<script setup lang="ts">
/**
 * What stands for the Member's role while it is unknown: one line, and after a failed read a
 * button that reads again. The parent shows it only while the role is null.
 */
const { activeMemberFailed, refreshActiveMember } = useOrganizations();
</script>
