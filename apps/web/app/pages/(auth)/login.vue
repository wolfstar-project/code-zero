<template>
  <section class="w-full">
    <h1 class="m-0 text-lg font-650 tracking-tight">{{ $t('auth.login.title') }}</h1>
    <p class="mb-6 mt-1 text-xs text-muted">{{ $t('auth.login.subtitle') }}</p>

    <form class="flex flex-col gap-3" @submit.prevent="onSubmit">
      <CzField :label="$t('auth.login.email')">
        <template #default="field">
          <CzInput v-model="email" autocomplete="email" required type="email" v-bind="field" />
        </template>
      </CzField>

      <CzField :label="$t('auth.login.password')">
        <template #default="field">
          <CzInput
            v-model="password"
            autocomplete="current-password"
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
        {{ isPending ? $t('auth.login.submitPending') : $t('auth.login.submit') }}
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

    <NuxtLink
      v-if="canSignUp"
      class="mt-5 min-h-11 flex items-center justify-center text-sm text-link"
      to="/signup"
    >
      {{ $t('auth.login.toSignUp') }}
    </NuxtLink>
  </section>
</template>

<script setup lang="ts">
/**
 * Sign-in only. Registration lives on `/signup`, which this page links to when the published
 * policy enables it; the link is hidden otherwise so a closed deployment offers no dead end.
 */
definePageMeta({ layout: 'auth' });

const capabilities = await useAuthCapabilities();
const { localizeAuthError } = useAuthErrorMessage();

const signInEmail = useSignIn('email');
const signInSocial = useSignIn('social');

const canSignUp = computed(() => capabilities.value.signup);
const canUseGithub = computed(() => capabilities.value.social.github);

const email = ref('');
const password = ref('');

const isPending = computed(
  () => signInEmail.status.value === 'pending' || signInSocial.status.value === 'pending',
);
const errorMessage = computed(() => {
  const error = signInEmail.error.value ?? signInSocial.error.value;
  return error ? localizeAuthError(error) : undefined;
});

async function onSubmit(): Promise<void> {
  await signInEmail.execute({ email: email.value, password: password.value });
}

async function onGithub(): Promise<void> {
  await signInSocial.execute({ provider: 'github' });
}
</script>
