import {
  githubTokenFromEnvironment,
  ingestWebhook,
  installationChangeEvent,
  recordWebhookRefusal,
} from '@code-zero/api';
import {
  findInstallationByExternalId,
  removeInstallation,
  setInstallationSuspended,
} from '@code-zero/database';
import { githubInstallationChange, githubProvider } from '@code-zero/source-control';

/**
 * The production GitHub webhook entry point at `POST /webhooks/github`.
 *
 * This route only adapts transport: it maps headers and body onto the provider-neutral webhook
 * contract and injects the deployment's durable stores. Signature verification, provider
 * routing, policy checks, delivery claims, and everything that can execute repository work stay
 * behind `ingestWebhook`, and the durable `deliveryClaimStore` is what lets a redelivered issue
 * event observe the recorded outcome across restarts and other instances instead of starting a
 * duplicate run. Without a configured secret or checkout the route fails closed and ingests
 * nothing.
 *
 * An `installation` delivery that suspends, unsuspends or deletes an Installation updates the
 * Installation store and appends one audit record, when the installation service is on. It is
 * verified before anything else and needs no checkout. The record is written before the change,
 * so a failed write never loses it. An Installation the store does not hold, or a report that
 * matches the stored state, changes nothing, records nothing and answers `accepted`, so the
 * provider does not redeliver it.
 *
 * On the managed cloud a delivery creates a Task only for a repository an Organization chose,
 * through an Installation it holds and that is not suspended. A self-hosted deployment keeps
 * running every delivery against its single checkout, `CODE_ZERO_CHECKOUT_PATH`.
 */
export default defineEventHandler(async (event) => {
  const secret = githubWebhookSecretFromEnvironment(process.env);
  if (!secret) throw errors.misconfigured('GITHUB_WEBHOOK_SECRET');

  const request = toWebRequest(event);
  const body = await request.text();
  const headers = Object.fromEntries(request.headers.entries());

  if (headers['x-github-event'] === 'installation' && installationService()) {
    const answer = await handleInstallationDelivery({ body, headers }, secret);
    if (answer.status === 'rejected') setResponseStatus(event, 400);
    return answer;
  }

  const checkoutPath = checkoutPathFromEnvironment(process.env);
  if (!checkoutPath) throw errors.misconfigured('CODE_ZERO_CHECKOUT_PATH');

  // Refused while the settings are invalid, like every other run: a delivery must not start work on
  // defaults nobody chose.
  const policy = await deploymentRunPolicy();
  if (!policy.ok) throw errors.unavailable('The deployment settings are invalid');

  let outcome;
  try {
    outcome = await ingestWebhook(
      { body, headers },
      {
        providers: [{ kind: 'github', secret }],
        checkoutPath,
        store: taskStore,
        deliveryClaims: deliveryClaimStore,
        github: { token: githubTokenFromEnvironment() },
        policy: policy.value,
        owners: await webhookOwners(),
      },
    );
  } catch (error) {
    throw errors.internal(error);
  }

  // The response never carries the run's evidence or result; GitHub's delivery log only needs
  // the disposition, and everything else is reachable through the authenticated control plane.
  // A rejected delivery is a client-side signature failure, not a server fault, so it answers
  // 400 with its own body rather than an error envelope.
  if (outcome.status === 'rejected') {
    setResponseStatus(event, 400);
    return { status: 'rejected' };
  }
  if (outcome.status === 'ignored') return { status: 'ignored', reason: outcome.reason };
  // A refused delivery created no Task. It answers 200, so the provider does not redeliver it.
  // This route has no request logger, so it writes the denied record to the audit store itself:
  // the trail keeps a refusal like a grant. Anyone who may comment on a repository can make the
  // provider send more, so one record stands for each Installation, repository and reason per
  // hour; a repeat in that hour answers the same and writes nothing. A failed write answers 500,
  // so the gap shows in the delivery log, and frees the claim, so the next refusal is recorded.
  if (outcome.status === 'refused') {
    try {
      await recordWebhookRefusal(outcome, {
        store: auditLogStore,
        claims: webhookRefusalClaims,
        at: new Date(),
        id: `audit_${globalThis.crypto.randomUUID()}`,
      });
    } catch (error) {
      throw errors.internal(error);
    }
    return { status: 'refused', reason: outcome.reason };
  }
  return { status: 'accepted', taskId: outcome.result.id };
});

/**
 * Apply a verified `installation` delivery. A bad signature or body is `rejected`; a change that
 * the store did not hold is accepted and recorded nowhere, so no Installation of another
 * deployment, and no redelivery, leaves a record or fails the delivery.
 */
async function handleInstallationDelivery(
  delivery: { readonly body: string; readonly headers: Record<string, string> },
  secret: string,
): Promise<{ status: 'rejected' | 'ignored' | 'accepted'; reason?: string }> {
  if (!githubProvider.verifyWebhook(delivery, secret)) return { status: 'rejected' };
  let payload: unknown;
  try {
    payload = JSON.parse(delivery.body);
  } catch {
    // A signed body that is not JSON is a sender fault; the answer is the same as a bad signature.
    return { status: 'rejected' };
  }
  const change = githubInstallationChange('installation', payload);
  if (!change) return { status: 'ignored', reason: 'No Installation change in this event' };

  try {
    // Look up first and audit before the change, so a failed audit write leaves the change to
    // the redelivery: the record is never lost. A redelivery after a failed change can repeat the
    // record; that is accepted. A report that matches the stored state records nothing.
    const stored = await findInstallationByExternalId(database(), 'github', change.installationId);
    if (stored === null) return { status: 'accepted' };
    if (change._tag !== 'Deleted' && stored.suspended === (change._tag === 'Suspended'))
      return { status: 'accepted' };
    await auditLogStore.append(
      installationChangeEvent(
        change,
        new Date().toISOString(),
        `audit_${globalThis.crypto.randomUUID()}`,
      ),
    );
    if (change._tag === 'Deleted')
      await removeInstallation(database(), 'github', change.installationId);
    else
      await setInstallationSuspended(
        database(),
        'github',
        change.installationId,
        change._tag === 'Suspended',
      );
  } catch (error) {
    throw errors.internal(error);
  }
  return { status: 'accepted' };
}
