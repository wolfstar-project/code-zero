<template>
  <AppNavbar :title="$t('organizations.section.title')" />

  <!-- One section per route, so a section has its own URL and the back button works. -->
  <!-- The tabs scroll sideways where they are wider than a phone. -->
  <div v-if="tabs.length > 0" class="overflow-x-auto px-4 pt-4 sm:px-6 sm:pt-6">
    <CzTabs v-model="section" :aria-label="$t('organizations.section.aria')" :tabs="tabs" />
  </div>

  <NuxtPage />
</template>

<script setup lang="ts">
import {
  organizationSections,
  type OrganizationSection,
} from '../../../modules/organizations/utils/sections';

/** The sections that need Organizations; the others are the deployment's own. */
const ORGANIZATION_SECTIONS: ReadonlySet<OrganizationSection> = new Set(['general', 'members']);

// Literal `t()` calls: `i18n:report` sees a key only there.
const SECTION_LABELS = {
  general: () => t('organizations.section.general'),
  members: () => t('organizations.section.members'),
  installations: () => t('organizations.section.installations'),
  deployment: () => t('organizations.section.deployment'),
  billing: () => t('organizations.section.billing'),
} satisfies Record<OrganizationSection, () => string>;

const route = useRoute();
const { t } = useI18n();
const capabilities = await useAuthCapabilities();
const enableOrganizations = computed(() => capabilities.value.organizations);

// Whether this reader may see the deployment settings is the server's answer to the read the
// Deployment page makes: only a refusal hides the tab, so any other failure still has a page
// that reports it.
const settings = useSettings(useSettingsReader());
onMounted(settings.refresh);
const deploymentAdmin = computed(
  () =>
    settings.view.value !== null ||
    (settings.error.value !== null && settings.error.value !== 'forbidden'),
);

const sections = computed(() =>
  organizationSections({
    dev: import.meta.dev,
    // An Installation belongs to an Organization, so the service alone is not enough.
    installations: capabilities.value.installations && enableOrganizations.value,
    deploymentAdmin: deploymentAdmin.value,
  }).filter((section) => enableOrganizations.value || !ORGANIZATION_SECTIONS.has(section)),
);

const tabs = computed(() =>
  sections.value.map((value) => ({ value, label: SECTION_LABELS[value]() })),
);

function sectionOf(path: string): OrganizationSection | undefined {
  return (Object.keys(SECTION_LABELS) as OrganizationSection[]).find((candidate) =>
    path.endsWith(`/organization/${candidate}`),
  );
}

// Without Organizations, General and Members have nothing to show: send the reader to
// Deployment, so the bare `/organization` and `g o` land somewhere useful.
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

// One title for every section, named after its tab.
useHead({
  title: () => {
    const current = sectionOf(route.path);
    const name = current ? SECTION_LABELS[current]() : t('organizations.section.title');
    return `${name} · Code Zero`;
  },
});

const section = computed<string | undefined>({
  get: () => sectionOf(route.path),
  set: (next) => {
    const target = sections.value.find((candidate) => candidate === next);
    if (target && target !== sectionOf(route.path)) void navigateTo(`/organization/${target}`);
  },
});
</script>
