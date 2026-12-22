<template>
  <section>
    <h2 class="m-0 text-sm text-ink font-650">
      {{ $t('organizations.members.title') }}
    </h2>
    <OrganizationsRoleStatus v-if="member.role === null" />
    <p v-else-if="!member.manages" class="m-0 mt-1 text-xs text-muted">
      {{ $t('organizations.members.managerOnly') }}
    </p>

    <AppListStatus
      v-if="members.length === 0 && membersRead !== 'loaded'"
      :pending="membersRead === 'pending'"
      :failed="membersRead === 'failed'"
      :pending-label="$t('organizations.members.loading')"
      :failed-label="$t('organizations.members.loadFailed')"
      @retry="refreshMembers()"
    />
    <p v-else-if="members.length === 0" class="m-0 mt-2 text-xs text-muted">
      {{ $t('organizations.members.empty') }}
    </p>

    <template v-else>
      <!-- A phone has no room for four columns: one block per Member. -->
      <ul :aria-label="$t('organizations.members.title')" class="m-0 mt-3 list-none p-0 md:hidden">
        <li
          v-for="row in members"
          :key="row.id"
          class="flex items-center gap-2 border-b border-line py-2 text-xs"
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate text-ink font-650">{{ row.user.name }}</span>
            <span class="block truncate text-muted">{{ row.user.email }}</span>
          </span>
          <div v-if="canChangeRole(row)" class="w-36 shrink-0">
            <label :for="`${id}-p-${row.id}`" class="sr-only">
              {{ $t('organizations.members.roleLabel', { name: row.user.name }) }}
            </label>
            <CzSelect
              :id="`${id}-p-${row.id}`"
              :model-value="row.role"
              :options="roleOptions"
              :disabled="pending"
              @update:model-value="(role) => changeRole(row, role)"
            />
          </div>
          <span v-else class="shrink-0 text-muted">{{ roleLabel(row.role) }}</span>
          <CzButton
            v-if="canRemove(row)"
            variant="ghost"
            class="shrink-0 max-md:h-11 max-md:w-11 max-md:px-0"
            :disabled="pending"
            :aria-label="$t('organizations.members.removeLabel', { name: row.user.name })"
            @click="removing = row"
          >
            <Icon aria-hidden="true" class="h-4 w-4" name="lucide:trash-2" />
          </CzButton>
        </li>
      </ul>

      <div class="mt-3 overflow-x-auto max-md:hidden">
        <CzDataTable
          :columns="columns"
          :rows="members"
          :row-key="rowKey"
          :label="$t('organizations.members.title')"
        >
          <template #name="{ row }">{{ row.user.name }}</template>
          <template #email="{ row }">
            <span class="text-muted">{{ row.user.email }}</span>
          </template>
          <template #role="{ row }">
            <div v-if="canChangeRole(row)" class="w-40">
              <label :for="`${id}-d-${row.id}`" class="sr-only">
                {{ $t('organizations.members.roleLabel', { name: row.user.name }) }}
              </label>
              <CzSelect
                :id="`${id}-d-${row.id}`"
                :model-value="row.role"
                :options="roleOptions"
                :disabled="pending"
                @update:model-value="(role) => changeRole(row, role)"
              />
            </div>
            <span v-else>{{ roleLabel(row.role) }}</span>
          </template>
          <template #actions="{ row }">
            <CzButton
              v-if="canRemove(row)"
              variant="ghost"
              :disabled="pending"
              :aria-label="$t('organizations.members.removeLabel', { name: row.user.name })"
              @click="removing = row"
            >
              {{ $t('organizations.members.remove') }}
            </CzButton>
          </template>
        </CzDataTable>
      </div>
    </template>

    <template v-if="showsInvitations">
      <h2 class="m-0 mt-8 text-sm text-ink font-650">
        {{ $t('organizations.invitations.title') }}
      </h2>
      <p v-if="invitations.length === 0 && !invitationsFailed" class="m-0 mt-2 text-xs text-muted">
        {{ $t('organizations.invitations.empty') }}
      </p>
      <ul
        v-else-if="invitations.length > 0"
        :aria-label="$t('organizations.invitations.title')"
        class="m-0 mt-3 list-none p-0"
      >
        <li
          v-for="invitation in invitations"
          :key="invitation.id"
          class="flex items-center gap-3 border-b border-line py-2 text-xs"
        >
          <span class="min-w-0 flex-1 truncate text-ink">{{ invitation.email }}</span>
          <span class="shrink-0 text-muted">{{ roleLabel(invitation.role) }}</span>
          <CzButton
            variant="ghost"
            class="shrink-0 max-md:h-11"
            :disabled="pending"
            :aria-label="$t('organizations.invitations.cancelLabel', { email: invitation.email })"
            @click="cancelInvitation(invitation.id)"
          >
            {{ $t('organizations.invitations.cancel') }}
          </CzButton>
        </li>
      </ul>
    </template>

    <CzDialog
      :open="removing !== null"
      :title="$t('organizations.members.removeDialog.title', { name: removing?.user.name ?? '' })"
      :description="$t('organizations.members.removeDialog.body')"
      :close-label="$t('organizations.members.removeDialog.close')"
      @update:open="(open) => open || (removing = null)"
    >
      <div class="flex justify-end gap-2">
        <CzButton variant="secondary" class="max-md:h-11" @click="removing = null">
          {{ $t('organizations.members.removeDialog.cancel') }}
        </CzButton>
        <CzButton variant="danger" class="max-md:h-11" @click="confirmRemove">
          {{ $t('organizations.members.removeDialog.confirm') }}
        </CzButton>
      </div>
    </CzDialog>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';

import type { OrganizationMember } from '../types/organization';

const { invitable = false } = defineProps<{
  /** The deployment serves Invitations into an Organization. */
  invitable?: boolean;
}>();

const {
  activeOrganization,
  members,
  membersRead,
  invitations,
  invitationsFailed,
  activeMember: ownMembership,
  pending,
  refreshMembers,
  refreshInvitations,
  updateMemberRole,
  removeMember,
  cancelInvitation,
} = useOrganizations();
const activeMember = useActiveMember();
const member = computed(() => activeMember.value);
const roleLabel = useRoleLabel();
const { t } = useI18n();
const id = useId();

const removing = ref<OrganizationMember | null>(null);

const columns = computed(() => [
  { key: 'name', label: t('organizations.members.name') },
  { key: 'email', label: t('organizations.members.email') },
  { key: 'role', label: t('organizations.members.role') },
  // A `member` has no action, and an empty column says nothing.
  ...(member.value.manages
    ? [{ key: 'actions', label: t('organizations.members.actions'), align: 'end' as const }]
    : []),
]);
const rowKey = (row: OrganizationMember): string => row.id;

// `owner` is not offered: the server lets only an owner grant it, and it is not granted here.
const roleOptions = computed(() => [
  { value: 'member', label: t('organizations.roles.member') },
  { value: 'admin', label: t('organizations.roles.admin') },
]);

const isOwner = (role: string): boolean => role.split(',').includes('owner');
const ownerCount = computed(() => members.value.filter((row) => isOwner(row.role)).length);

function canChangeRole(row: OrganizationMember): boolean {
  return member.value.manages && (row.role === 'member' || row.role === 'admin');
}

// The server refuses an admin who removes an owner, and anyone who removes the last owner.
function canRemove(row: OrganizationMember): boolean {
  // Removing oneself is leaving, which this page does not offer.
  if (!member.value.manages || row.id === ownMembership.value?.id) return false;
  if (!isOwner(row.role)) return true;
  return isOwner(member.value.role ?? '') && ownerCount.value > 1;
}

function changeRole(row: OrganizationMember, role: string | undefined): void {
  if ((role === 'member' || role === 'admin') && role !== row.role) {
    void updateMemberRole(row.id, role);
  }
}

async function confirmRemove() {
  const row = removing.value;
  removing.value = null;
  if (row) await removeMember(row.id);
}

const showsInvitations = computed(() => invitable && member.value.manages);

// Both reads start on mount, the Members first: each read clears the shared error as it starts, so
// one started later would wipe the failure of an earlier one.
onMounted(() => {
  void refreshMembers();
  watch(
    () => [activeOrganization.value?.id, showsInvitations.value] as const,
    ([organizationId, shows]) => {
      if (organizationId && shows) void refreshInvitations();
    },
    { immediate: true },
  );
});
</script>
