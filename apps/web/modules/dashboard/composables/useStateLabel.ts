import type { ControlPlaneTaskStatus } from '@code-zero/api';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

/**
 * The label of a Task state in the page's language (`needs you` for `needs-human`).
 *
 * Every key is spelled out, so `i18n:report` can find each one; a lookup built from the state
 * would hide them from it.
 */
export function useStateLabel(): (status: ControlPlaneTaskStatus) => string {
  const { t } = useI18n();

  const labels = computed<Record<ControlPlaneTaskStatus, string>>(() => ({
    queued: t('dashboard.status.queued'),
    running: t('dashboard.status.running'),
    completed: t('dashboard.status.completed'),
    'needs-human': t('dashboard.status.needs-human'),
    failed: t('dashboard.status.failed'),
  }));

  return (status) => labels.value[status];
}
