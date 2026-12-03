import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';

import { createEvent } from 'h3';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The route's Nitro auto-imports, stubbed before the route module loads.
 *
 * `vi.hoisted` runs ahead of the static import below, so the handler module evaluates against
 * these doubles rather than reaching for globals that exist only inside a running server.
 * `requireUserSession` is the one that decides the outcome under test; the rest record whether
 * the handler went on to read task data or open a stream.
 */
const nitro = vi.hoisted(() => {
  const stream = {
    push: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    onClosed: vi.fn<(callback: () => void) => void>(),
    send: vi.fn<() => Promise<string>>(() => Promise.resolve('streaming')),
  };
  const doubles = {
    stream,
    requireUserSession: vi.fn<() => Promise<{ user: { id: string } }>>(),
    createEventStream: vi.fn<() => typeof stream>(() => stream),
    currentOverview: vi.fn<() => Promise<{ tasks: [] }>>(() => Promise.resolve({ tasks: [] })),
    subscribeOverview: vi.fn<() => () => void>(() => () => undefined),
  };
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  vi.stubGlobal('requireUserSession', doubles.requireUserSession);
  vi.stubGlobal('createEventStream', doubles.createEventStream);
  vi.stubGlobal('currentOverview', doubles.currentOverview);
  vi.stubGlobal('subscribeOverview', doubles.subscribeOverview);
  vi.stubGlobal('errors', { tooManyRequests: (reason: string) => new Error(reason) });
  return doubles;
});

import events from '../../server/api/events.get.js';

/** What `@onmax/nuxt-better-auth`'s `requireUserSession` raises when the request has no session. */
function unauthorized(): Error & { statusCode: number } {
  return Object.assign(new Error('Unauthorized'), { statusCode: 401 });
}

/** A real, empty h3 event: the handler reads nothing from it once the session check is stubbed. */
function request() {
  const incoming = new IncomingMessage(new Socket());
  return createEvent(incoming, new ServerResponse(incoming));
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('GET /api/events', () => {
  it('refuses a request without a session before reading any task', async () => {
    nitro.requireUserSession.mockRejectedValueOnce(unauthorized());

    await expect(events(request())).rejects.toMatchObject({ statusCode: 401 });
    expect(nitro.currentOverview).not.toHaveBeenCalled();
    expect(nitro.subscribeOverview).not.toHaveBeenCalled();
    expect(nitro.createEventStream).not.toHaveBeenCalled();
  });

  it('streams the overview to a signed-in account', async () => {
    nitro.requireUserSession.mockResolvedValueOnce({ user: { id: 'usr_1' } });

    await expect(events(request())).resolves.toBe('streaming');
    expect(nitro.subscribeOverview).toHaveBeenCalledOnce();
    expect(nitro.currentOverview).toHaveBeenCalledOnce();
  });
});
