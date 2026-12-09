<template>
  <CzScreenOverlay
    v-model:open="open"
    :title="$t('auth.settings.title')"
    :close-label="$t('common.actions.close')"
  >
    <div class="mx-auto max-w-3xl">
      <!-- One section per route, so a section has its own URL. -->
      <CzTabs v-model="section" :aria-label="$t('auth.settings.sections')" :tabs="tabs">
        <template #profile><AccountProfile /></template>
        <template #security><AccountSecurity :two-factor="capabilities.twoFactor" /></template>
        <template #sessions><AccountSessions /></template>
        <template #preferences><AccountPreferences /></template>
      </CzTabs>
    </div>
  </CzScreenOverlay>
</template>

<script setup lang="ts">
import {
  overlayReturnPath,
  parseUserSettingsSection,
  userSettingsSections,
} from '../../../../modules/shared/utils/navigation';

/**
 * The user's own settings, a full-screen overlay at `/settings/<section>`. An unknown section is a
 * 404. Esc and the close button return to the page the overlay opened over.
 */
definePageMeta({
  validate: (route) =>
    parseUserSettingsSection((route.params as Record<string, unknown>).section) !== null,
});

const route = useRoute();
const { t } = useI18n();
const capabilities = await useAuthCapabilities();

const tabs = computed(() =>
  userSettingsSections.map((value) => ({ value, label: t(`auth.settings.tabs.${value}`) })),
);

const current = computed(() =>
  parseUserSettingsSection((route.params as Record<string, unknown>).section),
);

// `replace`, not `push`: a replaced entry keeps `history.state.back`, so closing still finds the
// page the overlay opened over after the user has moved between sections.
const section = computed<string | undefined>({
  get: () => current.value ?? undefined,
  set: (next) => {
    const target = parseUserSettingsSection(next);
    if (target && target !== current.value) {
      void navigateTo(`/settings/${target}`, { replace: true });
    }
  },
});

// Always open: the route is what shows or hides the overlay, so closing means leaving it.
const open = computed({
  get: () => true,
  set: (next) => {
    if (!next)
      void navigateTo(overlayReturnPath(window.history.state as { back?: unknown } | null));
  },
});
</script>
