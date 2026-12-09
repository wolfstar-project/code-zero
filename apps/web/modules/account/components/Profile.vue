<template>
  <form class="max-w-md flex flex-col gap-4" @submit.prevent="onSubmit">
    <h2 class="m-0 text-sm font-700">{{ $t('auth.settings.profile.title') }}</h2>

    <CzField :label="$t('auth.settings.profile.name')">
      <template #default="field">
        <CzInput v-model="name" v-bind="field" autocomplete="name" required />
      </template>
    </CzField>

    <CzField
      :label="$t('auth.settings.profile.email')"
      :hint="$t('auth.settings.profile.emailHint')"
    >
      <template #default="field">
        <CzInput :model-value="user?.email ?? ''" v-bind="field" readonly type="email" />
      </template>
    </CzField>

    <p v-if="errorMessage" class="m-0 text-xs text-danger" role="alert">{{ errorMessage }}</p>
    <p v-else-if="saved" class="m-0 text-xs text-muted" role="status">
      {{ $t('auth.settings.profile.saved') }}
    </p>

    <div>
      <CzButton
        class="max-md:h-11"
        type="submit"
        variant="primary"
        :disabled="!changed"
        :loading="update.status.value === 'pending'"
      >
        {{ $t('auth.settings.save') }}
      </CzButton>
    </div>
  </form>
</template>

<script setup lang="ts">
/** The name goes through Better Auth's `updateUser`. The email is read-only: changing it needs a verification flow this deployment does not offer here. */
const { user, fetchSession } = useUserSession();
const { localizeAuthError } = useAuthErrorMessage();
const update = useAuthClientAction((client) => client.updateUser);

const name = ref(user.value?.name ?? '');
const saved = ref(false);

const changed = computed(() => {
  const next = name.value.trim();
  return next.length > 0 && next !== (user.value?.name ?? '');
});
const errorMessage = computed(() =>
  update.error.value ? localizeAuthError(update.error.value, 'auth.settings.errors.generic') : '',
);

async function onSubmit(): Promise<void> {
  if (!changed.value || update.status.value === 'pending') return;
  saved.value = false;
  await update.execute({ name: name.value.trim() });
  if (update.status.value !== 'success') return;
  await fetchSession({ force: true });
  name.value = user.value?.name ?? name.value;
  saved.value = true;
}
</script>
