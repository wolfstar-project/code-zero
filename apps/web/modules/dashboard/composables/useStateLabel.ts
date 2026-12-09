import type { ControlPlaneTaskStatus } from '@code-zero/api';
import type { TaskState } from '@code-zero/shared';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

/** A Task row carries a `ControlPlaneTaskStatus`; its log carries every `TaskState` it passed through. */
export type StateName = ControlPlaneTaskStatus | TaskState;

/**
 * The label of a Task state in the page's language (`needs you` for `needs-human`).
 *
 * Every key is spelled out, so `i18n:report` can find each one; a lookup built from the state
 * would hide them from it.
 */
export function useStateLabel(): (status: StateName) => string {
  const { t } = useI18n();

  const labels = computed<Record<StateName, string>>(() => ({
    queued: t('dashboard.status.queued'),
    running: t('dashboard.status.running'),
    discovering: t('dashboard.status.discovering'),
    understanding: t('dashboard.status.understanding'),
    validating: t('dashboard.status.validating'),
    planning: t('dashboard.status.planning'),
    executing: t('dashboard.status.executing'),
    verifying: t('dashboard.status.verifying'),
    reviewing: t('dashboard.status.reviewing'),
    completed: t('dashboard.status.completed'),
    'needs-human': t('dashboard.status.needs-human'),
    failed: t('dashboard.status.failed'),
  }));

  return (status) => labels.value[status];
}
