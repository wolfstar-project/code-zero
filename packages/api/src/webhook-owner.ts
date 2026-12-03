import { parseOrganizationLimits, type Edition, type OrganizationLimits } from '@code-zero/config';
import type { DeliveryScope } from '@code-zero/source-control';

import type { RepositoryMode } from './repositories.js';

/** What the store knows about the Installation and repository a delivery names. */
export type DeliveryLookup =
  /** No Organization holds this Installation. */
  | { readonly _tag: 'Unattached' }
  | { readonly _tag: 'Suspended'; readonly organizationId: string }
  /** The Organization holds the Installation but did not choose this repository. */
  | { readonly _tag: 'NotChosen'; readonly organizationId: string }
  | {
      readonly _tag: 'Chosen';
      readonly organizationId: string;
      readonly mode: RepositoryMode;
      /** The Organization's stored limits document, unparsed; null when it chose none. */
      readonly limits: unknown;
    };

/** Who a webhook delivery's Task belongs to, or why it may have none. */
export type WebhookOwner =
  /** The deployment's own work: a self-hosted install and its single checkout. */
  | { readonly _tag: 'Deployment' }
  | {
      readonly _tag: 'Organization';
      readonly organizationId: string;
      readonly mode: RepositoryMode;
      readonly limits: OrganizationLimits;
    }
  | { readonly _tag: 'Refused'; readonly reason: string };

/** Why a delivery creates no Task. Shared by the webhook answer and the audit record. */
const WEBHOOK_REFUSALS = {
  noScope: 'The delivery names no Installation, so no Organization owns it',
  unattached: 'No Organization holds the Installation that sent this delivery',
  suspended: 'The Installation that sent this delivery is suspended',
  notChosen: 'The Organization did not choose this repository',
  limits: 'The stored limits of the Organization do not parse',
} as const;

/**
 * Decide which Organization owns a delivery, if any.
 *
 * On a self-hosted install every delivery is the deployment's own work, whatever the store says,
 * so a single checkout keeps working with no Installation attached. On the managed cloud a Task
 * exists only for a repository an Organization chose through an Installation it holds and that is
 * not suspended. Everything else is refused, and so are limits that no longer parse: running them
 * unbounded would give the Organization more than it chose.
 */
export function webhookOwner(
  edition: Edition,
  scope: DeliveryScope | null,
  lookup: DeliveryLookup | null,
): WebhookOwner {
  if (edition === 'self-hosted') return { _tag: 'Deployment' };
  if (scope === null || lookup === null) return refused(WEBHOOK_REFUSALS.noScope);
  if (lookup._tag === 'Unattached') return refused(WEBHOOK_REFUSALS.unattached);
  if (lookup._tag === 'Suspended') return refused(WEBHOOK_REFUSALS.suspended);
  if (lookup._tag === 'NotChosen') return refused(WEBHOOK_REFUSALS.notChosen);
  const limits = parseOrganizationLimits(lookup.limits);
  if (!limits.ok) return refused(WEBHOOK_REFUSALS.limits);
  return {
    _tag: 'Organization',
    organizationId: lookup.organizationId,
    mode: lookup.mode,
    limits: limits.value,
  };
}

function refused(reason: string): WebhookOwner {
  return { _tag: 'Refused', reason };
}
