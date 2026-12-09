import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime';
import { createError, setResponseHeader } from 'h3';
import { clearNuxtState } from 'nuxt/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import {
  useDashboardOverview,
  useDashboardStream,
} from '~~/modules/dashboard/composables/useDashboardOverview';
import { useLiveOverview } from '~~/modules/dashboard/composables/useLiveOverview';

const { navigateTo } = vi.hoisted(() => ({
  navigateTo: vi.fn<(to: unknown) => Promise<void>>(() => Promise.resolve()),
}));

mockNuxtImport('navigateTo', () => navigateTo);

/** What the composable reaches on an `EventSource`; enough to replay a connection's life. */
interface FakeSource {
  readonly url: string;
  closed: boolean;
  addEventListener(type: string, listener: (event: unknown) => void): void;
  close(): void;
  emit(type: string, event?: unknown): void;
}

let sources: FakeSource[] = [];

function fakeSource(url: string): FakeSource {
  const listeners = new Map<string, ((event: unknown) => void)[]>();
  const source: FakeSource = {
    url,
    closed: false,
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    close() {
      source.closed = true;
    },
    emit(type, event = {}) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
  return source;
}

/**
 * What `/api/auth/get-session` answers the probe the composable makes after a stream error. A
 * value is sent as JSON with status 200, the way Better Auth answers; a number is an error status.
 * A promise holds the answer back until it settles.
 */
let sessionAnswer: unknown = null;
/** How many probes the endpoint has finished answering. */
let probesAnswered = 0;

registerEndpoint('/api/auth/get-session', {
  method: 'GET',
  handler: async (event) => {
    const answer: unknown = await sessionAnswer;
    probesAnswered += 1;
    if (typeof answer === 'number') throw createError({ statusCode: answer });
    setResponseHeader(event, 'content-type', 'application/json');
    return JSON.stringify(answer);
  },
});

const Host = defineComponent({
  setup() {
    useLiveOverview(['dashboard', 'overview']);
    return () => h('div');
  },
});

async function mountWithStream(): Promise<Awaited<ReturnType<typeof mountSuspended>>> {
  const wrapper = await mountSuspended(Host);
  expect(sources).toHaveLength(1);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  return wrapper;
}

/**
 * Lets the probe's request finish and the composable act on it, without moving the faked reconnect
 * clock. `vi.waitFor` would advance that clock while it polls; `setImmediate` is not faked.
 */
async function probeSettled(): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) {
    if (probesAnswered > 0 && navigateTo.mock.calls.length + vi.getTimerCount() > 0) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error('The composable did not act on the session probe');
}

describe('useLiveOverview', () => {
  beforeEach(() => {
    sources = [];
    navigateTo.mockClear();
    sessionAnswer = null;
    probesAnswered = 0;
    vi.stubGlobal('EventSource', function FakeEventSource(url: string) {
      const source = fakeSource(url);
      sources.push(source);
      return source;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ['the session endpoint answers no session', null],
    ['the session endpoint answers 401', 401],
    ['the session endpoint answers 403', 403],
  ])('stops reconnecting and sends the page to sign in when %s', async (_label, answer) => {
    sessionAnswer = answer;
    const wrapper = await mountWithStream();

    sources[0]?.emit('error');
    await probeSettled();
    await vi.advanceTimersByTimeAsync(15_000);

    expect(sources).toHaveLength(1);
    expect(sources[0]?.closed).toBe(true);
    expect(navigateTo).toHaveBeenCalledTimes(1);
    expect(navigateTo).toHaveBeenCalledWith({ path: '/login', query: { redirect: '/' } });
    wrapper.unmount();
  });

  it.each([
    ['the session still holds', { session: { id: 'session' }, user: { id: 'user' } }],
    ['the server answers 502', 502],
    ['the server answers 503', 503],
  ])('reconnects once after the backoff when %s', async (_label, answer) => {
    sessionAnswer = answer;
    const wrapper = await mountWithStream();

    sources[0]?.emit('error');
    await probeSettled();
    await vi.advanceTimersByTimeAsync(1_499);
    expect(sources).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(sources).toHaveLength(2);
    expect(sources[1]?.url).toBe('/api/events');
    expect(navigateTo).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(15_000);
    expect(sources).toHaveLength(2);
    wrapper.unmount();
  });

  it('neither reconnects nor navigates when the page unmounts while the probe is in flight', async () => {
    const answer = Promise.withResolvers<unknown>();
    sessionAnswer = answer.promise;
    const wrapper = await mountWithStream();

    sources[0]?.emit('error');
    wrapper.unmount();
    answer.resolve(null);
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
    expect(probesAnswered).toBe(1);
    await vi.advanceTimersByTimeAsync(15_000);

    expect(sources).toHaveLength(1);
    expect(navigateTo).not.toHaveBeenCalled();
  });
});

const Shell = defineComponent({
  setup() {
    useDashboardStream();
    const { live } = useDashboardOverview();
    return () => h('p', live.value);
  },
});

describe('the live indicator of the shell', () => {
  beforeEach(() => {
    clearNuxtState();
    sources = [];
    sessionAnswer = { session: { id: 'session' }, user: { id: 'user' } };
    probesAnswered = 0;
    vi.stubGlobal('EventSource', function FakeEventSource(url: string) {
      const source = fakeSource(url);
      sources.push(source);
      return source;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('goes from connecting to live to stale as the stream opens and then drops', async () => {
    const wrapper = await mountSuspended(Shell);
    expect(wrapper.text()).toBe('connecting');

    sources[0]?.emit('open');
    await vi.waitFor(() => {
      expect(wrapper.text()).toBe('live');
    });

    sources[0]?.emit('error');
    await vi.waitFor(() => {
      expect(wrapper.text()).toBe('stale');
    });
    wrapper.unmount();
  });

  it('stays connecting when the stream fails before it ever carried anything', async () => {
    const wrapper = await mountSuspended(Shell);

    sources[0]?.emit('error');
    await vi.waitFor(() => {
      expect(probesAnswered).toBeGreaterThan(0);
    });

    expect(wrapper.text()).toBe('connecting');
    wrapper.unmount();
  });
});
