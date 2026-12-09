import { formatTimeAgo, useNow } from '@vueuse/core';
import { useI18n } from 'vue-i18n';

type UnitName = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

/** How often an age on screen moves on. The finest unit shown is a minute, so 30 s is enough. */
const TICK_MS = 30_000;

/**
 * Formats an ISO time as a short age (`now`, `18 min`, `1 h`) in the page's language.
 *
 * The returned function reads a ticking clock, so a template that calls it re-renders as time
 * passes. Messages are built per call, so a language change shows at once.
 */
export function useAge(): (iso: string) => string {
  const { t } = useI18n();
  const now = useNow({ interval: TICK_MS });

  return (iso) =>
    formatTimeAgo<UnitName>(
      new Date(iso),
      {
        messages: {
          justNow: t('dashboard.age.justNow'),
          // The unit messages already carry the whole phrase; nothing wraps it.
          past: (age: string) => age,
          future: (age: string) => age,
          invalid: '',
          second: (n) => t('dashboard.age.second', { n }),
          minute: (n) => t('dashboard.age.minute', { n }),
          hour: (n) => t('dashboard.age.hour', { n }),
          day: (n) => t('dashboard.age.day', { n }),
          week: (n) => t('dashboard.age.week', { n }),
          month: (n) => t('dashboard.age.month', { n }),
          year: (n) => t('dashboard.age.year', { n }),
        },
      },
      now.value,
    );
}
