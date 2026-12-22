import { useI18n } from 'vue-i18n';

/**
 * The translated name of a Member's stored role. Several roles are comma-separated, as Better Auth
 * stores them. A role Code Zero does not define shows as stored.
 */
export function useRoleLabel(): (role: string) => string {
  const { t } = useI18n();
  // Literal `t()` calls: `i18n:report` sees a key only there.
  const labels: Readonly<Record<string, (() => string) | undefined>> = {
    owner: () => t('organizations.roles.owner'),
    admin: () => t('organizations.roles.admin'),
    member: () => t('organizations.roles.member'),
  };
  return (role) =>
    role
      .split(',')
      .map((name) => name.trim())
      .map((name) => labels[name]?.() ?? name)
      .join(', ');
}
