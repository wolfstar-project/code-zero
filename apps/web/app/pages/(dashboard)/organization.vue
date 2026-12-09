<template>
  <AppNavbar :title="$t('organizations.section.title')" />

  <!-- One section per route, so a section has its own URL and the back button works. -->
  <div class="px-4 pt-4 sm:px-6 sm:pt-6">
    <CzTabs v-model="section" :aria-label="$t('organizations.section.aria')" :tabs="tabs" />
  </div>

  <NuxtPage />
</template>

<script setup lang="ts">
const SECTIONS = ['general', 'members', 'deployment'] as const;
/** The sections that need Organizations; Deployment is the deployment's own. */
const ORGANIZATION_SECTIONS: ReadonlySet<string> = new Set(['general', 'members']);
type Section = (typeof SECTIONS)[number];

const route = useRoute();
const { t } = useI18n();
const capabilities = await useAuthCapabilities();
const enableOrganizations = computed(() => capabilities.value.organizations);

const tabs = computed(() => [
  ...(enableOrganizations.value
    ? [
        { value: 'general', label: t('organizations.section.general') },
        { value: 'members', label: t('organizations.section.members') },
      ]
    : []),
  { value: 'deployment', label: t('organizations.section.deployment') },
]);

function sectionOf(path: string): Section | undefined {
  return SECTIONS.find((candidate) => path.endsWith(`/organization/${candidate}`));
}

// Without Organizations, General and Members have nothing to show: send the reader to the one
// section that does, so the bare `/organization` and `g o` land somewhere useful.
watch(
  () => route.path,
  (path) => {
    const current = sectionOf(path);
    if (!enableOrganizations.value && current && ORGANIZATION_SECTIONS.has(current)) {
      void navigateTo('/organization/deployment', { replace: true });
    }
  },
  { immediate: true },
);

const section = computed<string | undefined>({
  get: () => sectionOf(route.path),
  set: (next) => {
    const target = SECTIONS.find((candidate) => candidate === next);
    if (target && target !== sectionOf(route.path)) void navigateTo(`/organization/${target}`);
  },
});
</script>
