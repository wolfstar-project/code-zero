<template>
  <section class="w-full">
    <h1 class="m-0 text-lg font-650 tracking-tight">{{ $t('auth.signup.title') }}</h1>
    <p class="mb-6 mt-1 text-xs text-muted">{{ $t('auth.login.subtitle') }}</p>

    <template v-if="canSignUp">
      <form class="flex flex-col gap-3" @submit.prevent="onSubmit">
        <CzField :label="$t('auth.login.name')">
          <template #default="field">
            <CzInput v-model="name" autocomplete="name" required type="text" v-bind="field" />
          </template>
        </CzField>

        <CzField :label="$t('auth.login.email')">
          <template #default="field">
            <CzInput v-model="email" autocomplete="email" required type="email" v-bind="field" />
          </template>
        </CzField>

        <CzField :label="$t('auth.login.password')">
          <template #default="field">
            <CzInput
              v-model="password"
              autocomplete="new-password"
              required
              type="password"
              v-bind="field"
            />
          </template>
        </CzField>

        <p
          v-if="errorMessage"
          class="m-0 border border-danger/35 bg-danger/8 p-2.5 text-xs text-danger"
          role="alert"
        >
          {{ errorMessage }}
        </p>

        <CzButton :loading="isPending" size="md" type="submit" variant="primary">
          {{ isPending ? $t('auth.signup.submitPending') : $t('auth.signup.submit') }}
        </CzButton>
      </form>

      <template v-if="canUseGithub">
        <p class="my-4 text-center label-upper">
          {{ $t('auth.login.separator') }}
        </p>
        <CzButton :disabled="isPending" class="w-full" size="md" @click="onGithub">
          {{ $t('auth.login.github') }}
        </CzButton>
      </template>
    </template>

    <p v-else class="m-0 mt-4 text-xs text-muted">{{ $t('auth.signup.closed') }}</p>

    <NuxtLink class="mt-5 min-h-11 flex items-center justify-center text-sm text-link" to="/login">
      {{ $t('auth.signup.toSignIn') }}
    </NuxtLink>
  </section>
</template>

<script setup lang="ts">
/**
 * Registration lives on its own route rather than behind a toggle on the sign-in page, so the two
 * flows have distinct URLs to link to, bookmark, and gate.
 *
 * The `signup` capability, read from `/api/capabilities` at runtime, only decides what this page
 * offers. The server enforces the same policy on its own from the same environment, independent
 * of this page, so the closed state below is presentation, not the actual gate.
 */
definePageMeta({ layout: 'auth' });

const capabilities = await useAuthCapabilities();
const { localizeAuthError } = useAuthErrorMessage();

const signUpEmail = useSignUp('email');
const signInSocial = useSignIn('social');

const canSignUp = computed(() => capabilities.value.signup);
const canUseGithub = computed(() => capabilities.value.social.github);

const email = ref('');
const password = ref('');
const name = ref('');

const isPending = computed(
  () => signUpEmail.status.value === 'pending' || signInSocial.status.value === 'pending',
);
const errorMessage = computed(() => {
  const error = signUpEmail.error.value ?? signInSocial.error.value;
  return error ? localizeAuthError(error) : undefined;
});

async function onSubmit(): Promise<void> {
  await signUpEmail.execute({ email: email.value, password: password.value, name: name.value });
}

async function onGithub(): Promise<void> {
  await signInSocial.execute({ provider: 'github' });
}
</script>
