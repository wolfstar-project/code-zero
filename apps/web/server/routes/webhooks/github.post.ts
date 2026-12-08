import { githubTokenFromEnvironment, ingestWebhook, recordWebhookRefusal } from '@code-zero/api';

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
 * On the managed cloud a delivery creates a Task only for a repository an Organization chose,
 * through an Installation it holds and that is not suspended. A self-hosted deployment keeps
 * running every delivery against its single checkout, `CODE_ZERO_CHECKOUT_PATH`.
 */
export default defineEventHandler(async (event) => {
  const secret = githubWebhookSecretFromEnvironment(process.env);
  if (!secret) throw errors.misconfigured('GITHUB_WEBHOOK_SECRET');
  const checkoutPath = checkoutPathFromEnvironment(process.env);
  if (!checkoutPath) throw errors.misconfigured('CODE_ZERO_CHECKOUT_PATH');

  // Refused while the settings are invalid, like every other run: a delivery must not start work on
  // defaults nobody chose.
  const policy = await deploymentRunPolicy();
  if (!policy.ok) throw errors.unavailable('The deployment settings are invalid');

  const request = toWebRequest(event);
  let outcome;
  try {
    outcome = await ingestWebhook(
      {
        body: await request.text(),
        headers: Object.fromEntries(request.headers.entries()),
      },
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
