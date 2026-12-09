<template>
  <section class="w-full">
    <p v-if="view._tag === 'Working'" class="m-0 text-xs text-muted" role="status">
      {{ $t('organizations.installCallback.working') }}
    </p>
    <CzEmptyState v-else :title="copy.title" :body="copy.body">
      <template #action>
        <CzButton class="max-md:h-11" to="/">{{
          $t('organizations.installCallback.back')
        }}</CzButton>
      </template>
    </CzEmptyState>
  </section>
</template>

<script setup lang="ts">
import { ORPCError } from '@orpc/client';
import { useI18n } from 'vue-i18n';
import {
  afterInstallPath,
  callbackErrorKey,
  callbackOutcome,
  type CallbackErrorKey,
} from '~~/modules/onboarding/utils/callback';

/**
 * Where GitHub sends the person after the App is installed.
 *
 * A transit page: it has no shell, because it only attaches the Installation and moves on. The
 * query is read once into a `CallbackOutcome`; the server decides whether the claim holds.
 */
definePageMeta({ layout: 'auth' });

type View =
  | { readonly _tag: 'Working' }
  | { readonly _tag: 'Requested' }
  | { readonly _tag: 'Failed'; readonly key: CallbackErrorKey | 'invalid' };

const { $orpc } = useNuxtApp();
const outcome = callbackOutcome(useRoute().query);
const view = ref<View>(
  outcome._tag === 'Complete'
    ? { _tag: 'Working' }
    : outcome._tag === 'Requested'
      ? { _tag: 'Requested' }
      : { _tag: 'Failed', key: 'invalid' },
);
const { t } = useI18n();
// Spelled out rather than interpolated, so `i18n:report` can verify every key exists.
const copy = computed(() => {
  const current = view.value;
  const key = current._tag === 'Failed' ? current.key : 'requested';
  switch (key) {
    case 'forbidden':
      return {
        title: t('organizations.installCallback.forbidden.title'),
        body: t('organizations.installCallback.forbidden.body'),
      };
    case 'conflict':
      return {
        title: t('organizations.installCallback.conflict.title'),
        body: t('organizations.installCallback.conflict.body'),
      };
    case 'unreachable':
      return {
        title: t('organizations.installCallback.unreachable.title'),
        body: t('organizations.installCallback.unreachable.body'),
      };
    case 'unavailable':
      return {
        title: t('organizations.installCallback.unavailable.title'),
        body: t('organizations.installCallback.unavailable.body'),
      };
    case 'invalid':
      return {
        title: t('organizations.installCallback.invalid.title'),
        body: t('organizations.installCallback.invalid.body'),
      };
    case 'requested':
      return {
        title: t('organizations.installCallback.requested.title'),
        body: t('organizations.installCallback.requested.body'),
      };
    case 'generic':
      return {
        title: t('organizations.installCallback.generic.title'),
        body: t('organizations.installCallback.generic.body'),
      };
  }
});

// Client only: the call proves the Member's session, and the one-time `code` must not be spent
// by a server render that the browser then repeats.
onMounted(async () => {
  if (outcome._tag !== 'Complete') return;
  let installation;
  try {
    installation = await $orpc.installations.complete(outcome.input);
  } catch (caught) {
    // Only the code picks the copy; the server's message never reaches the page.
    view.value = {
      _tag: 'Failed',
      key: callbackErrorKey(caught instanceof ORPCError ? caught.code : undefined),
    };
    return;
  }
  // Outside the `try`: a navigation that rejects after the attach must not say "not connected".
  await navigateTo(afterInstallPath(installation), { replace: true });
});
</script>
