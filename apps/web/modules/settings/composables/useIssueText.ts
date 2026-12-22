import { useI18n } from 'vue-i18n';

import type { IssueText } from '../utils/form';

/** A field's issues as the one message `CzField` shows, or undefined while there are none. */
export function useIssueText(): (issues: readonly IssueText[] | undefined) => string | undefined {
  const { t } = useI18n();
  return (issues) =>
    issues?.map((issue) => ('key' in issue ? t(issue.key) : issue.text)).join(' ') || undefined;
}
