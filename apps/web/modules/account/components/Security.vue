<template>
  <div class="max-w-md flex flex-col gap-8">
    <form class="flex flex-col gap-4" @submit.prevent="onChangePassword">
      <h2 class="m-0 text-sm font-700">{{ $t('auth.settings.security.password.title') }}</h2>

      <CzField :label="$t('auth.settings.security.password.current')">
        <template #default="field">
          <CzInput
            v-model="currentPassword"
            v-bind="field"
            autocomplete="current-password"
            required
            type="password"
          />
        </template>
      </CzField>

      <CzField
        :label="$t('auth.settings.security.password.next')"
        :hint="$t('auth.settings.security.password.hint')"
      >
        <template #default="field">
          <CzInput
            v-model="newPassword"
            v-bind="field"
            autocomplete="new-password"
            required
            type="password"
          />
        </template>
      </CzField>

      <p v-if="passwordError" class="m-0 text-xs text-danger" role="alert">{{ passwordError }}</p>
      <p v-else-if="passwordChanged" class="m-0 text-xs text-muted" role="status">
        {{ $t('auth.settings.security.password.changed') }}
      </p>

      <div>
        <CzButton
          class="max-md:h-11"
          type="submit"
          variant="primary"
          :loading="changePassword.status.value === 'pending'"
        >
          {{ $t('auth.settings.security.password.submit') }}
        </CzButton>
      </div>
    </form>

    <section v-if="twoFactor" class="flex flex-col gap-4">
      <h2 class="m-0 text-sm font-700">{{ $t('auth.settings.security.twoFactor.title') }}</h2>

      <!-- Enrolling: the server has made the key; two-factor stays off until a code proves it. -->
      <form v-if="enrolment" class="flex flex-col gap-4" @submit.prevent="onVerify">
        <p class="m-0 text-xs text-muted">{{ $t('auth.settings.security.twoFactor.scan') }}</p>
        <div v-if="enrolment.secret">
          <p class="m-0 text-xs font-650">{{ $t('auth.settings.security.twoFactor.key') }}</p>
          <code class="mono select-all break-all text-xs">{{ enrolment.secret }}</code>
        </div>
        <div v-if="enrolment.backupCodes.length > 0">
          <p class="m-0 text-xs font-650">{{ $t('auth.settings.security.twoFactor.backup') }}</p>
          <p class="m-0 text-xs text-muted">
            {{ $t('auth.settings.security.twoFactor.backupHint') }}
          </p>
          <ul class="mono m-0 mt-1 grid list-none grid-cols-2 gap-x-4 p-0 text-xs">
            <li v-for="backupCode in enrolment.backupCodes" :key="backupCode">{{ backupCode }}</li>
          </ul>
        </div>
        <CzField :label="$t('auth.settings.security.twoFactor.code')">
          <template #default="field">
            <CzInput
              v-model="code"
              v-bind="field"
              autocomplete="one-time-code"
              inputmode="numeric"
              required
            />
          </template>
        </CzField>
        <p v-if="twoFactorError" class="m-0 text-xs text-danger" role="alert">
          {{ twoFactorError }}
        </p>
        <div class="flex gap-2">
          <CzButton
            class="max-md:h-11"
            type="submit"
            variant="primary"
            :loading="verifyTotp.status.value === 'pending'"
          >
            {{ $t('auth.settings.security.twoFactor.verify') }}
          </CzButton>
          <CzButton class="max-md:h-11" variant="ghost" @click="cancelEnrolment">
            {{ $t('auth.settings.cancel') }}
          </CzButton>
        </div>
      </form>

      <form v-else class="flex flex-col gap-4" @submit.prevent="onToggle">
        <p class="m-0 text-xs text-muted" role="status">
          {{
            enabled
              ? $t('auth.settings.security.twoFactor.on')
              : $t('auth.settings.security.twoFactor.off')
          }}
        </p>
        <CzField
          :label="$t('auth.settings.security.twoFactor.password')"
          :hint="$t('auth.settings.security.twoFactor.passwordHint')"
        >
          <template #default="field">
            <CzInput
              v-model="confirmPassword"
              v-bind="field"
              autocomplete="current-password"
              required
              type="password"
            />
          </template>
        </CzField>
        <p v-if="twoFactorError" class="m-0 text-xs text-danger" role="alert">
          {{ twoFactorError }}
        </p>
        <div>
          <CzButton
            class="max-md:h-11"
            type="submit"
            :variant="enabled ? 'danger' : 'primary'"
            :loading="busy"
          >
            {{
              enabled
                ? $t('auth.settings.security.twoFactor.disable')
                : $t('auth.settings.security.twoFactor.enable')
            }}
          </CzButton>
        </div>
      </form>
    </section>
  </div>
</template>

<script setup lang="ts">
import { hasTwoFactor, totpSecret } from '../utils/device';

/**
 * Change the password and, when the deployment offers it, turn two-factor authentication on or
 * off. Every call is Better Auth's own; the server decides whether a password is right.
 *
 * Turning two-factor on is two steps: `twoFactor.enable` makes the key and the backup codes, and
 * the account stays unprotected until `twoFactor.verifyTotp` accepts a code from the app that
 * holds the key. Until then the page shows the enrolment, not "on".
 */
const { twoFactor } = defineProps<{
  /** Whether the deployment offers two-factor authentication: `capabilities.twoFactor`. */
  twoFactor: boolean;
}>();

const { user, fetchSession } = useUserSession();
const { localizeAuthError } = useAuthErrorMessage();

const changePassword = useAuthClientAction((client) => client.changePassword);
const enable = useAuthClientAction((client) => client.twoFactor.enable);
const verifyTotp = useAuthClientAction((client) => client.twoFactor.verifyTotp);
const disable = useAuthClientAction((client) => client.twoFactor.disable);

const currentPassword = ref('');
const newPassword = ref('');
const passwordChanged = ref(false);

const confirmPassword = ref('');
const code = ref('');
const enrolment = ref<{ secret: string | null; backupCodes: readonly string[] } | null>(null);

const enabled = computed(() => hasTwoFactor(user.value));
const busy = computed(
  () => enable.status.value === 'pending' || disable.status.value === 'pending',
);

const passwordError = computed(() =>
  changePassword.error.value
    ? localizeAuthError(changePassword.error.value, 'auth.settings.errors.generic')
    : '',
);
// The server answered `enable` with a method this page cannot enrol (an emailed code).
const unsupported = ref(false);
const twoFactorError = computed(() => {
  const error = enable.error.value ?? verifyTotp.error.value ?? disable.error.value;
  if (error) return localizeAuthError(error, 'auth.settings.errors.generic');
  return unsupported.value ? localizeAuthError(null, 'auth.settings.errors.generic') : '';
});

async function onChangePassword(): Promise<void> {
  if (changePassword.status.value === 'pending') return;
  passwordChanged.value = false;
  await changePassword.execute({
    currentPassword: currentPassword.value,
    newPassword: newPassword.value,
    // A changed password ends every other sign-in: the old password may be the leak.
    revokeOtherSessions: true,
  });
  if (changePassword.status.value !== 'success') return;
  currentPassword.value = '';
  newPassword.value = '';
  passwordChanged.value = true;
}

async function onToggle(): Promise<void> {
  if (busy.value) return;
  if (enabled.value) {
    await disable.execute({ password: confirmPassword.value });
    if (disable.status.value !== 'success') return;
    confirmPassword.value = '';
    await fetchSession({ force: true });
    return;
  }
  unsupported.value = false;
  await enable.execute({ password: confirmPassword.value });
  if (enable.status.value !== 'success') return;
  confirmPassword.value = '';
  const result = enable.data.value?.data;
  if (!result || !('totpURI' in result)) {
    unsupported.value = true;
    return;
  }
  enrolment.value = { secret: totpSecret(result.totpURI), backupCodes: result.backupCodes };
}

async function onVerify(): Promise<void> {
  if (verifyTotp.status.value === 'pending') return;
  await verifyTotp.execute({ code: code.value });
  if (verifyTotp.status.value !== 'success') return;
  code.value = '';
  enrolment.value = null;
  await fetchSession({ force: true });
}

function cancelEnrolment(): void {
  enrolment.value = null;
  code.value = '';
}
</script>
