import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';

import type { MembershipStore, StoredTask } from '@code-zero/api';
import { createEvent } from 'h3';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { streamMessage } from '../../server/utils/overview.js';

/** What the session double answers: a signed-in account and its active Organization, or nothing. */
type SessionState = { readonly activeOrganizationId: string | null } | null;

/**
 * The route's Nitro auto-imports, stubbed before the route module loads.
 *
 * `vi.hoisted` runs ahead of the static import below, so the handler module evaluates against
 * these doubles rather than reaching for globals that exist only inside a running server.
 * `requireUserSession` decides whether the request is let in at all; `serverAuth` is the Better
 * Auth instance the stream asks again before every push, so a test changes what it answers to
 * switch the session's Organization or sign it out while the stream is open.
 */
const nitro = vi.hoisted(() => {
  const closedCallbacks: (() => void)[] = [];
  const stream = {
    push: vi.fn<(message: unknown) => Promise<void>>(() => Promise.resolve()),
    onClosed: vi.fn<(callback: () => void) => void>((callback) => {
      closedCallbacks.push(callback);
    }),
    close: vi.fn<() => Promise<void>>(() => {
      for (const callback of closedCallbacks.splice(0)) callback();
      return Promise.resolve();
    }),
    send: vi.fn<() => Promise<string>>(() => Promise.resolve('streaming')),
  };
  const state: { session: SessionState; tasks: StoredTask[] } = { session: null, tasks: [] };
  const listeners: ((tasks: StoredTask[]) => void)[] = [];
  const auth = {
    api: {
      getSession: () =>
        Promise.resolve(
          state.session === null
            ? null
            : {
                session: { id: 'ses_1', activeOrganizationId: state.session.activeOrganizationId },
                user: { id: 'usr_1', email: 'ada@example.com' },
              },
        ),
      userHasPermission: () => Promise.resolve({ success: false }),
    },
  };
  const memberships: MembershipStore = {
    membership: (organizationId, userId) =>
      Promise.resolve(
        userId === 'usr_1' && ['org_a', 'org_b'].includes(organizationId)
          ? { role: 'member', managesPolicy: false, approvesTasks: false }
          : null,
      ),
  };
  const doubles = {
    stream,
    state,
    listeners,
    closedCallbacks,
    requireUserSession: vi.fn<() => Promise<{ user: { id: string } }>>(),
    createEventStream: vi.fn<() => typeof stream>(() => stream),
    currentTasks: vi.fn<() => Promise<StoredTask[]>>(() => Promise.resolve(state.tasks)),
    subscribeTasks: vi.fn<(listener: (tasks: StoredTask[]) => void) => () => void>((listener) => {
      listeners.push(listener);
      return () => undefined;
    }),
  };
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  vi.stubGlobal('requireUserSession', doubles.requireUserSession);
  vi.stubGlobal('createEventStream', doubles.createEventStream);
  vi.stubGlobal('currentTasks', doubles.currentTasks);
  vi.stubGlobal('subscribeTasks', doubles.subscribeTasks);
  vi.stubGlobal('serverAuth', () => auth);
  vi.stubGlobal('settingsAuthority', () => Promise.resolve({ edition: 'cloud' }));
  vi.stubGlobal('organizationMemberships', () => memberships);
  vi.stubGlobal('taskMemberships', (_edition: string, store: MembershipStore) => store);
  vi.stubGlobal('errors', { tooManyRequests: (reason: string) => new Error(reason) });
  return doubles;
});

import events from '../../server/api/events.get.js';

// The real decision, not a double: these cases pin what reaches the wire for a given session.
vi.stubGlobal('streamMessage', streamMessage);

/** What `@onmax/nuxt-better-auth`'s `requireUserSession` raises when the request has no session. */
function unauthorized(): Error & { statusCode: number } {
  return Object.assign(new Error('Unauthorized'), { statusCode: 401 });
}

/** A real, empty h3 event: the session doubles above answer for the cookie it would carry. */
function request() {
  const incoming = new IncomingMessage(new Socket());
  return createEvent(incoming, new ServerResponse(incoming));
}

/** A stored Task owned by `organizationId`. */
function taskOf(organizationId: string): StoredTask {
  return {
    id: `cz_${organizationId}`,
    repository: 'wolfstar-project/code-zero',
    status: 'running',
    createdAt: '2026-12-03T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
    events: [],
    organizationId,
  };
}

/** Every overview pushed so far, parsed, leaving out the heartbeats. */
function pushedOverviews(): unknown[] {
  return nitro.stream.push.mock.calls
    .map(([message]) => message)
    .filter((message): message is string => typeof message === 'string')
    .map((message) => {
      const overview: unknown = JSON.parse(message);
      return overview;
    });
}

/** An overview listing exactly one Task for each of `organizationIds`, in that order. */
function overviewOf(...organizationIds: string[]) {
  return { tasks: organizationIds.map((organizationId) => ({ organizationId })) };
}

/** Opens a stream for a signed-in account whose session has `activeOrganizationId` selected. */
async function connect(activeOrganizationId: string): Promise<void> {
  nitro.state.session = { activeOrganizationId };
  nitro.requireUserSession.mockResolvedValueOnce({ user: { id: 'usr_1' } });
  await expect(events(request())).resolves.toBe('streaming');
}

/** Hands every connected stream the store's Tasks, the way the shared broadcaster does. */
function broadcast(tasks: StoredTask[]): void {
  for (const listener of nitro.listeners) listener(tasks);
}

beforeEach(() => {
  vi.clearAllMocks();
  nitro.listeners.splice(0);
  nitro.state.session = null;
  nitro.state.tasks = [taskOf('org_a'), taskOf('org_b')];
});

afterEach(() => {
  // Ends every stream a case left open, so no heartbeat timer outlives it.
  for (const callback of nitro.closedCallbacks.splice(0)) callback();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('GET /api/events', () => {
  it('refuses a request without a session before reading any task', async () => {
    nitro.requireUserSession.mockRejectedValueOnce(unauthorized());

    await expect(events(request())).rejects.toMatchObject({ statusCode: 401 });
    expect(nitro.currentTasks).not.toHaveBeenCalled();
    expect(nitro.subscribeTasks).not.toHaveBeenCalled();
    expect(nitro.createEventStream).not.toHaveBeenCalled();
  });

  it('streams the overview to a signed-in account', async () => {
    await connect('org_a');

    expect(nitro.subscribeTasks).toHaveBeenCalledOnce();
    expect(nitro.currentTasks).toHaveBeenCalledOnce();
  });

  it('pushes only the active Organization’s Tasks on connect', async () => {
    await connect('org_a');

    await vi.waitFor(() => expect(pushedOverviews()).toMatchObject([overviewOf('org_a')]));
  });

  it('pushes the new Organization’s Tasks after the session switches', async () => {
    await connect('org_a');
    await vi.waitFor(() => expect(pushedOverviews()).toMatchObject([overviewOf('org_a')]));

    nitro.state.session = { activeOrganizationId: 'org_b' };
    broadcast([taskOf('org_a'), taskOf('org_b')]);

    await vi.waitFor(() =>
      expect(pushedOverviews()).toMatchObject([overviewOf('org_a'), overviewOf('org_b')]),
    );
  });

  it('closes the stream once the session is gone', async () => {
    await connect('org_a');
    await vi.waitFor(() => expect(pushedOverviews()).toMatchObject([overviewOf('org_a')]));

    nitro.state.session = null;
    broadcast([taskOf('org_a'), taskOf('org_b')]);

    await vi.waitFor(() => expect(nitro.stream.close).toHaveBeenCalledOnce());
    expect(pushedOverviews()).toMatchObject([overviewOf('org_a')]);
  });
});
