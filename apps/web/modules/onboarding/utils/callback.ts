/** What the GitHub App install callback asks the page to do. */
export type CallbackOutcome =
  | {
      readonly _tag: 'Complete';
      readonly input: { state: string; installationId: string; code: string };
    }
  /** `setup_action=request`: a GitHub owner must approve the Installation first. */
  | { readonly _tag: 'Requested' }
  | { readonly _tag: 'Invalid' };

/** The shape of a GitHub installation id, the same rule `installations.complete` applies. */
const INSTALLATION_ID = /^[1-9]\d{0,19}$/u;

/** One query value, or `undefined` when it is absent, empty, null or repeated. */
function single(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Read the callback query once. GitHub sends `installation_id`, `code`, `state` and `setup_action`.
 * The address bar is untrusted, so anything but one plain value of each is `Invalid`.
 */
export function callbackOutcome(query: Readonly<Record<string, unknown>>): CallbackOutcome {
  if (single(query.setup_action) === 'request') return { _tag: 'Requested' };
  const state = single(query.state);
  const installationId = single(query.installation_id);
  const code = single(query.code);
  if (state === undefined || code === undefined || installationId === undefined)
    return { _tag: 'Invalid' };
  if (!INSTALLATION_ID.test(installationId)) return { _tag: 'Invalid' };
  return { _tag: 'Complete', input: { state, installationId, code } };
}

/** Where the callback sends the Member after `installations.complete`. */
export function afterInstallPath(installation: { id: string }): string {
  return `/?installation=${encodeURIComponent(installation.id)}`;
}

/** The Installation the address names after an install, to match against the Organization's. */
export function installedId(query: Readonly<Record<string, unknown>>): string | undefined {
  return single(query.installation);
}

/** The copy key for a failed `installations.complete`. Only the code decides; the message never shows. */
export type CallbackErrorKey = 'forbidden' | 'conflict' | 'unreachable' | 'unavailable' | 'generic';

export function callbackErrorKey(code: string | undefined): CallbackErrorKey {
  switch (code) {
    case 'FORBIDDEN':
      return 'forbidden';
    case 'CONFLICT':
      return 'conflict';
    case 'BAD_GATEWAY':
      return 'unreachable';
    case 'NOT_IMPLEMENTED':
    case 'INTERNAL_SERVER_ERROR':
      return 'unavailable';
    default:
      return 'generic';
  }
}
