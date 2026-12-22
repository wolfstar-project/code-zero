<template>
  <CzMenu v-if="ready && loggedIn" :items="items" side="top">
    <template #trigger>
      <button
        class="w-full flex items-center rounded-md text-start transition hover:bg-raised max-md:h-14 md:h-11"
        :class="compact ? 'justify-center px-0' : 'gap-2.5 px-2'"
        type="button"
        :aria-label="compact ? $t('auth.session.menuLabel') : undefined"
        :title="compact ? displayName : undefined"
      >
        <CzAvatar :name="displayName" :src="user?.image ?? undefined" :locale="locale" />
        <span v-if="!compact" class="min-w-0 flex-1">
          <span class="sr-only">{{ $t('auth.session.signedInAs') }}</span>
          <span class="block truncate text-xs font-650">{{ displayName }}</span>
          <span class="block truncate text-3xs text-muted">{{ detail }}</span>
        </span>
        <Icon
          v-if="!compact"
          aria-hidden="true"
          class="h-4 w-4 shrink-0 text-muted"
          name="lucide:chevron-up"
        />
      </button>
    </template>
  </CzMenu>
</template>

<script setup lang="ts">
import { locales } from '@code-zero/i18n';
import type { LocaleCode } from '@code-zero/i18n';
import type { MenuItem } from '@code-zero/ui/layer/types';

const { compact = false } = defineProps<{
  /** The sidebar shows icons only: the trigger is the avatar alone. */
  compact?: boolean;
}>();

const { user, loggedIn, ready, signOut } = useUserSession();
const { organizations, activeOrganization, setActive } = useOrganizations();
const member = useActiveMember();
const roleLabel = useRoleLabel();
const colorMode = useColorMode();
const { t, locale, setLocale } = useI18n();

const displayName = computed(() => user.value?.name || user.value?.email || '');

/**
 * Under the name: the role and the Organization, as `owner · Acme`. Without an Organization, which
 * a deployment may switch off, the email says who is signed in.
 */
const detail = computed(() => {
  const organization = activeOrganization.value?.name;
  if (!organization) return user.value?.email ?? '';
  const role = member.value.role;
  return role === null ? organization : `${roleLabel(role)} · ${organization}`;
});

const items = computed<MenuItem[]>(() => {
  const switcher: MenuItem[] = organizations.value.map((organization) => ({
    _tag: 'action',
    label: organization.name,
    checked: organization.id === activeOrganization.value?.id,
    onSelect: () => {
      void setActive(organization.id);
    },
  }));
  const otherLanguages: MenuItem[] = Object.entries(locales)
    .filter(([code]) => code !== locale.value)
    .map(([code, definition]) => ({
      _tag: 'action',
      label: definition.label,
      onSelect: () => {
        void setLocale(code as LocaleCode);
      },
    }));
  const isDark = colorMode.value === 'dark';

  return [
    ...(switcher.length > 0 ? [...switcher, { _tag: 'separator' } as const] : []),
    { _tag: 'link', label: t('auth.session.userSettings'), to: '/settings/profile' },
    {
      _tag: 'action',
      label: t(isDark ? 'common.theme.light' : 'common.theme.dark'),
      onSelect: () => {
        colorMode.preference = isDark ? 'light' : 'dark';
      },
    },
    ...otherLanguages,
    { _tag: 'separator' },
    {
      _tag: 'action',
      label: t('auth.session.signOut'),
      onSelect: () => {
        void signOut();
      },
    },
  ];
});
</script>
