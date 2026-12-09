import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { readBody, setResponseStatus, type H3Event } from 'h3';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CallbackPage from '~/pages/onboarding/github/callback.vue';

let query: Record<string, string> = {};
const complete = vi.fn<(body: unknown) => void>();
let respond: (event: H3Event) => unknown = () => ({});
const navigate = vi.fn<(path: string) => Promise<void>>();

mockNuxtImport('useRoute', () => () => ({ query }));
// The real oRPC client talks to this endpoint, so the page is exercised through its own transport.
registerEndpoint('/rpc/installations/complete', {
  method: 'POST',
  handler: async (event) => {
    complete(await readBody(event));
    return respond(event);
  },
});

mockNuxtImport('navigateTo', () => (path: string) => navigate(path));

const FULL = { installation_id: '42', code: 'c', state: 's', setup_action: 'install' };

describe('GitHub install callback page', () => {
  beforeEach(() => {
    query = FULL;
    complete.mockReset();
    respond = () => ({});
    navigate.mockReset();
  });

  it('attaches the Installation and moves on', async () => {
    respond = () => ({ json: { id: 'inst_1' } });
    await mountSuspended(CallbackPage);
    await flushPromises();

    expect(complete).toHaveBeenCalledWith({
      json: { state: 's', installationId: '42', code: 'c' },
    });
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(navigate.mock.calls[0]?.[0]).toBe('/?installation=inst_1');
  });

  it('does not report "not connected" when navigation rejects after the attach', async () => {
    respond = () => ({ json: { id: 'inst_1' } });
    navigate.mockRejectedValue(new Error('navigation aborted'));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const page = await mountSuspended(CallbackPage);
    await flushPromises();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
    await flushPromises();
    process.off('unhandledRejection', unhandled);

    expect(page.text()).not.toContain('not connected');
    expect(page.text()).not.toContain('Another Organization');
    expect(page.text()).toContain('Connecting');
  });

  it('says another Organization holds it, and never shows the server message', async () => {
    respond = (event) => {
      setResponseStatus(event, 409);
      return {
        json: { defined: false, inferable: false, code: 'CONFLICT', message: 'row org_9 holds it' },
      };
    };
    const page = await mountSuspended(CallbackPage);
    await flushPromises();

    await vi.waitFor(() =>
      expect(page.text()).toContain('Another Organization already holds this Installation.'),
    );
    expect(page.text()).not.toContain('org_9');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not call the server for a link that needs a GitHub owner', async () => {
    query = { installation_id: '42', setup_action: 'request' };
    const page = await mountSuspended(CallbackPage);
    await flushPromises();

    expect(page.text()).toContain('Waiting for a GitHub owner');
    expect(complete).not.toHaveBeenCalled();
  });

  it('refuses an incomplete link without calling the server', async () => {
    query = { installation_id: '42' };
    const page = await mountSuspended(CallbackPage);
    await flushPromises();

    expect(page.text()).toContain('This link is not complete');
    expect(complete).not.toHaveBeenCalled();
  });
});
