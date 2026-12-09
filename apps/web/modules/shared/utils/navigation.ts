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

export const userSettingsSections = ['profile', 'security', 'sessions', 'preferences'] as const;
export type UserSettingsSection = (typeof userSettingsSections)[number];

/** The section a `/settings/<section>` URL names, or null, which the page answers with a 404. */
export function parseUserSettingsSection(value: unknown): UserSettingsSection | null {
  return userSettingsSections.find((section) => section === value) ?? null;
}

const FALLBACK_PATH = '/';
/** A stand-in origin: a path that resolves to any other origin was not a plain local path. */
const LOCAL_ORIGIN = 'http://local.invalid';
// eslint-disable-next-line no-control-regex -- the point is to refuse control characters
const CONTROL_OR_BACKSLASH = /[\u0000-\u001F\u007F\\]/u;

/**
 * Where Esc and the close button of the user settings overlay go: the page the overlay opened
 * over, else the Inbox.
 *
 * `state` is `history.state`, which the page's own history entries wrote but a link or an
 * extension can also set, so `back` is untrusted. Only a plain same-origin path passes. A scheme,
 * `//host`, a backslash (browsers read `/\host` as `//host`) or a control character (browsers drop
 * tabs and newlines, so `/\t/host` becomes `//host`) falls back to the Inbox. So does a path
 * under `/settings`: closing must leave the overlay, not move to another section of it.
 */
export function overlayReturnPath(state: { back?: unknown } | null): string {
  const back = state?.back;
  if (typeof back !== 'string' || !back.startsWith('/') || back.startsWith('//')) {
    return FALLBACK_PATH;
  }
  if (CONTROL_OR_BACKSLASH.test(back)) return FALLBACK_PATH;

  const resolved = URL.canParse(back, LOCAL_ORIGIN) ? new URL(back, LOCAL_ORIGIN) : null;
  if (resolved === null || resolved.origin !== LOCAL_ORIGIN) return FALLBACK_PATH;
  if (resolved.pathname === '/settings' || resolved.pathname.startsWith('/settings/')) {
    return FALLBACK_PATH;
  }
  return back;
}
