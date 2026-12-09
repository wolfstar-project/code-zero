import type { DashboardOverview } from '@code-zero/api';

export type NavigationKey = 'inbox' | 'tasks' | 'repositories' | 'audit';

export interface NavigationEntry {
  key: NavigationKey;
  to: string;
  icon: string;
  labelKey: string;
  /** Null hides the count: a zero or an unknown total says nothing. */
  count: { value: number; tone: 'accent' | 'neutral' } | null;
}

/** Every entry the shell can show, in display order. `pages` decides which of them exist. */
const ENTRIES: readonly Omit<NavigationEntry, 'count'>[] = [
  { key: 'inbox', to: '/', icon: 'lucide:inbox', labelKey: 'dashboard.nav.inbox' },
  { key: 'tasks', to: '/tasks', icon: 'lucide:list-checks', labelKey: 'dashboard.nav.tasks' },
  {
    key: 'repositories',
    to: '/repositories',
    icon: 'lucide:git-branch',
    labelKey: 'dashboard.nav.repositories',
  },
  { key: 'audit', to: '/audit', icon: 'lucide:scroll-text', labelKey: 'dashboard.nav.audit' },
];

/**
 * The shell navigation, with the counts the overview already carries.
 *
 * `pages` names the routes that exist, so an entry never links to a page this deployment does not
 * have. `repositories` is null while the deployment has no installation service.
 */
export function navigationEntries(input: {
  overview: DashboardOverview;
  repositories: number | null;
  pages: ReadonlySet<NavigationKey>;
}): NavigationEntry[] {
  const counts: Record<NavigationKey, NavigationEntry['count']> = {
    inbox: positive(input.overview.awaitingApproval, 'accent'),
    tasks: positive(input.overview.tasks.length, 'neutral'),
    repositories: input.repositories === null ? null : positive(input.repositories, 'neutral'),
    audit: null,
  };
  const entries: NavigationEntry[] = [];
  for (const entry of ENTRIES) {
    if (input.pages.has(entry.key)) entries.push({ ...entry, count: counts[entry.key] });
  }
  return entries;
}

function positive(value: number, tone: 'accent' | 'neutral'): NavigationEntry['count'] {
  return value > 0 ? { value, tone } : null;
}
