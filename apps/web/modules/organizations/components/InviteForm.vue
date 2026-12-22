<template>
  <!-- The Member list above it already says when the role did not load. -->
  <section v-if="member.manages">
    <h2 class="m-0 text-sm text-ink font-650">
      {{ $t('organizations.invite.title') }}
    </h2>

    <form class="mt-3 flex flex-wrap items-end gap-2" @submit.prevent="onSubmit">
      <div class="min-w-48 flex-1">
        <CzField v-slot="field" :label="$t('organizations.invite.email')">
          <CzInput v-bind="field" v-model="email" type="email" required />
        </CzField>
      </div>

      <div class="min-w-36">
        <CzField v-slot="field" :label="$t('organizations.invite.role')">
          <CzSelect v-bind="field" v-model="role" :options="roleOptions" />
        </CzField>
      </div>

      <CzButton type="submit" class="max-md:h-11" :loading="sending">
        {{ sending ? $t('organizations.invite.submitPending') : $t('organizations.invite.submit') }}
      </CzButton>
    </form>

    <p v-if="sent" class="m-0 mt-2 text-xs text-muted" role="status">
      {{ $t('organizations.invite.sent', { email: sent }) }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

const { inviteMember } = useOrganizations();
const activeMember = useActiveMember();
const member = computed(() => activeMember.value);
const { t } = useI18n();

// Written out as static `t()` calls rather than a dynamic `t(\`organizations.roles.${value}\`)`,
// since vue-i18n-extract's static usage report (`aube run i18n:report`) can't see interpolated
// keys and would otherwise report every role key as unused and fail the build.
const roleOptions = computed(() => [
  { value: 'member', label: t('organizations.roles.member') },
  { value: 'admin', label: t('organizations.roles.admin') },
]);

const email = ref('');
const role = ref('member');
const sent = ref('');
/** This form's own send: the shared `pending` also covers every other action of the page. */
const sending = ref(false);

async function onSubmit() {
  if (sending.value) return;
  sending.value = true;
  sent.value = '';
  // `inviteMember` resolves on failure too, so the flag always clears.
  const invited = await inviteMember({
    email: email.value,
    role: role.value === 'admin' ? 'admin' : 'member',
  });
  sending.value = false;
  // Only confirm once the server accepted it; the address is echoed back so the operator can spot
  // a typo before chasing a missing invitation.
  if (invited) {
    sent.value = email.value;
    email.value = '';
  }
}
</script>
