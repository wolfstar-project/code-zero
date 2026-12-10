/** What the Audit log filters by: the `actor` and `action` of `audit.list`. */
export interface AuditFilters {
  actor?: string;
  action?: string;
}

/**
 * A route query as `vue-router` gives it (`LocationQuery`), typed structurally: this file sits
 * outside every Nuxt tsconfig and takes no import from the router.
 */
type QueryInput = Readonly<Record<string, string | null | readonly (string | null)[] | undefined>>;

/** What `queryFromAuditFilters` hands back to `router.push` (`LocationQueryRaw`). */
export type AuditQueryOutput = Record<string, string>;

/** The server limits, so a URL the server would refuse never leaves the page. */
export const MAX_ACTOR_LENGTH = 256;
export const MAX_ACTION_LENGTH = 128;

/** The first string of a query value, trimmed; a bare `?key` (null) says nothing. */
function pick(value: QueryInput[string], maxLength: number): string | undefined {
  const list = Array.isArray(value) ? value : [value];
  const text = list.find((item): item is string => typeof item === 'string')?.trim();
  return text === undefined || text === '' || text.length > maxLength ? undefined : text;
}

/**
 * The filters a URL query names: `actor` and `action`, each trimmed. An empty or oversized value
 * drops out, so a hand-edited URL never reaches the server as a request it would refuse.
 */
export function auditFiltersFromQuery(query: QueryInput): AuditFilters {
  const filters: AuditFilters = {};
  const actor = pick(query.actor, MAX_ACTOR_LENGTH);
  if (actor !== undefined) filters.actor = actor;
  const action = pick(query.action, MAX_ACTION_LENGTH);
  if (action !== undefined) filters.action = action;
  return filters;
}

/** The URL query of a set of filters; only filters that are set appear. */
export function queryFromAuditFilters(filters: AuditFilters): AuditQueryOutput {
  const query: AuditQueryOutput = {};
  if (filters.actor !== undefined) query.actor = filters.actor;
  if (filters.action !== undefined) query.action = filters.action;
  return query;
}

/** Sign-in records come from Better Auth and have no server filter: keep the ones that match. */
export function matchesAuditFilters(
  row: { actor: string; action: string },
  filters: AuditFilters,
): boolean {
  return (
    (filters.actor === undefined || row.actor === filters.actor) &&
    (filters.action === undefined || row.action === filters.action)
  );
}
