<template>
  <form
    v-if="activeOrganization"
    class="flex max-w-md flex-col gap-4"
    novalidate
    @submit.prevent="save"
  >
    <CzField
      v-slot="field"
      :label="$t('organizations.general.name')"
      :error="nameError ? $t('organizations.general.nameRequired') : undefined"
    >
      <CzInput v-bind="field" v-model="name" :readonly="!member.manages" />
    </CzField>

    <CzField v-slot="field" :label="$t('organizations.general.slug')" :error="slugMessage">
      <CzInput v-bind="field" v-model="slug" class="font-mono" :readonly="!member.manages" />
    </CzField>

    <div v-if="member.manages" class="flex items-center gap-3">
      <CzButton type="submit" variant="primary" class="max-md:h-11" :loading="pending">
        {{ $t('organizations.general.save') }}
      </CzButton>
      <p class="m-0 text-xs text-muted" role="status">
        {{ saved ? $t('organizations.general.saved') : '' }}
      </p>
    </div>
    <OrganizationsRoleStatus v-else-if="member.role === null" />
    <p v-else class="m-0 text-xs text-muted">
      {{ $t('organizations.general.managerOnly') }}
    </p>
  </form>
  <OrganizationsReadStatus v-else>
    <p class="m-0 text-xs text-muted">{{ $t('organizations.noneSelected') }}</p>
  </OrganizationsReadStatus>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import { parseProfile } from '../utils/profile';

const { activeOrganization, pending, update } = useOrganizations();
const activeMember = useActiveMember();
const member = computed(() => activeMember.value);
const { t } = useI18n();

const name = ref('');
const slug = ref('');
const nameError = ref(false);
const slugError = ref<'format' | 'taken' | null>(null);
const saved = ref(false);

const slugMessage = computed(() => {
  if (slugError.value === 'format') return t('organizations.general.slugFormat');
  if (slugError.value === 'taken') return t('organizations.general.slugTaken');
  return undefined;
});

// The form starts from the stored values, and starts over when they change: another Organization
// became active, or a save was read back.
watch(
  () => [
    activeOrganization.value?.id,
    activeOrganization.value?.name,
    activeOrganization.value?.slug,
  ],
  () => {
    name.value = activeOrganization.value?.name ?? '';
    slug.value = activeOrganization.value?.slug ?? '';
    nameError.value = false;
    slugError.value = null;
  },
  { immediate: true },
);

async function save() {
  const organization = activeOrganization.value;
  if (!organization || !member.value.manages || pending.value) return;
  const profile = parseProfile({ name: name.value, slug: slug.value }, organization.slug);
  saved.value = false;
  nameError.value = profile._tag === 'Invalid' && profile.emptyName;
  slugError.value = profile._tag === 'Invalid' && profile.badSlug ? 'format' : null;
  if (profile._tag === 'Invalid') return;
  const result = await update({ name: profile.name, slug: profile.slug });
  if (result._tag === 'SlugTaken') slugError.value = 'taken';
  saved.value = result._tag === 'Saved';
}
</script>
