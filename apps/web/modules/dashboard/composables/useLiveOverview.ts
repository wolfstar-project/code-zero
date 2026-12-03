// Imported explicitly rather than relying on Nuxt auto-imports, so the dependency stays visible at
// the call site, the same way `modules/audit/composables/useAuditLogs.ts` does it.
import { useQueryClient } from '@tanstack/vue-query';
import { navigateTo, useRoute } from 'nuxt/app';
import { computed, onBeforeUnmount, onMounted, readonly, ref, type Ref } from 'vue';

import { REDIRECT_QUERY_KEY } from '../../auth/utils/redirect.js';
import type { DashboardOverview } from '../types/dashboard.js';

/**
 * How long a stream may stay quiet before the page stops presenting its data as current. Longer
 * than the server's 20s heartbeat, so an idle-but-healthy connection is never called stale.
 */
const STALE_AFTER_MS = 45_000;

/** Matches the server's own reconnect expectations without hammering it after a restart. */
const RECONNECT_DELAY_MS = 1_500;

/** Better Auth's session read, mounted in-process by `server/auth.config.ts`. */
const SESSION_PATH = '/api/auth/get-session';

/** Why a stream ended: the session behind it is gone, or only the connection is. */
type StreamEnd = 'signed-out' | 'dropped';

export interface LiveOverview {
  /** Whether the stream is currently carrying updates. */
  connected: Readonly<Ref<boolean>>;
  /**
   * Whether the last message is old enough that the page should say so.
   *
   * Old data on a monitoring surface is worse than none, because it still looks authoritative.
   */
  stale: Readonly<Ref<boolean>>;
}

/**
 * Keeps the dashboard overview current from `/api/events`, writing each message straight into the
 * TanStack Query cache the page already reads.
 *
 * `setQueryData` rather than `invalidateQueries`: the message *is* the new overview, so refetching
 * would ask the server for what it just sent. The query itself stays the loader for the first
 * paint and for a client that never gets a stream open.
 *
 * Takes the query key rather than reaching for `useNuxtApp().$orpc`: the page already holds the
 * typed client.
 *
 * Client-only. `EventSource` does not exist during SSR, and a server render has no window in which
 * a later message could arrive anyway.
 *
 * A stream that ends because its session ended is not reconnected: the page goes to sign-in, the
 * way the auth middleware sends a signed-out visitor there, with the same return path.
 */
export function useLiveOverview(queryKey: readonly unknown[]): LiveOverview {
  const queryClient = useQueryClient();

  const connected = ref(false);
  const lastMessageAt = ref(0);
  const now = ref(Date.now());

  const stale = computed(
    () => lastMessageAt.value > 0 && now.value - lastMessageAt.value > STALE_AFTER_MS,
  );

  if (import.meta.client) {
    const route = useRoute();
    let source: EventSource | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    // Set on unmount, so a probe still in flight then neither reopens the stream nor navigates.
    let disposed = false;
    const clock = setInterval(() => {
      now.value = Date.now();
    }, 1_000);

    const open = (): void => {
      const stream = new EventSource('/api/events');
      source = stream;
      stream.addEventListener('open', () => {
        connected.value = true;
      });
      stream.addEventListener('message', (message: MessageEvent<string>) => {
        connected.value = true;
        lastMessageAt.value = Date.now();
        now.value = lastMessageAt.value;
        try {
          const parsed: unknown = JSON.parse(message.data);
          // Checked rather than asserted: the cache this writes into is what the page renders, so
          // a frame that is not an overview has to be dropped instead of blanking the board.
          if (isOverview(parsed)) queryClient.setQueryData(queryKey, parsed);
        } catch {
          // A truncated frame is not worth tearing the connection down for: the next message
          // carries the whole overview again.
        }
      });
      // Named so it never reaches the `message` listener above as an empty overview (see
      // `server/api/events.get.ts`). Counted toward freshness all the same: it is the server
      // proving the connection is still alive between overviews, and a stream that only ever
      // updated freshness on an overview would call a healthy, merely quiet connection stale.
      stream.addEventListener('heartbeat', () => {
        connected.value = true;
        lastMessageAt.value = Date.now();
        now.value = lastMessageAt.value;
      });
      // Fires for a dropped connection and for a refused one alike, and `EventSource` hides the
      // status that would tell them apart. The probe asks the session endpoint instead: a 401 from
      // `/api/events` means exactly that Better Auth found no session. `EventSource` retries on its
      // own, but not after the server closed the stream deliberately, so the reconnect is explicit.
      stream.addEventListener('error', () => {
        connected.value = false;
        stream.close();
        void afterError();
      });
    };

    const afterError = async (): Promise<void> => {
      const end = await streamEnd();
      if (disposed) return;
      if (end === 'signed-out') {
        await navigateTo({ path: '/login', query: { [REDIRECT_QUERY_KEY]: route.fullPath } });
        return;
      }
      if (reconnect === undefined)
        reconnect = setTimeout(() => {
          reconnect = undefined;
          open();
        }, RECONNECT_DELAY_MS);
    };

    onMounted(open);
    onBeforeUnmount(() => {
      disposed = true;
      clearInterval(clock);
      if (reconnect !== undefined) clearTimeout(reconnect);
      source?.close();
      connected.value = false;
    });
  }

  return { connected: readonly(connected), stale: readonly(stale) };
}

/**
 * Asks the session endpoint why the stream ended.
 *
 * `$fetch` rather than the module's `fetchSession`: that one clears the session on any failure, so
 * a server restart would read as a sign-out. Here only an answer from the server counts as one: no
 * session, or a 401/403. A network error or any other status is a dropped connection.
 */
async function streamEnd(): Promise<StreamEnd> {
  // No retry of its own: the reconnect's backoff is already the retry.
  return $fetch<unknown>(SESSION_PATH, { query: { disableCookieCache: true }, retry: 0 }).then(
    // Better Auth answers a signed-out read with `null` and status 200.
    (session): StreamEnd => (session === null ? 'signed-out' : 'dropped'),
    (error: unknown): StreamEnd => (isRefusal(error) ? 'signed-out' : 'dropped'),
  );
}

/** Whether a failed `$fetch` carried a 401 or 403 from the server. */
function isRefusal(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return false;
  return error.statusCode === 401 || error.statusCode === 403;
}

/** The one field the page cannot render without; everything else is counters it defaults to zero. */
function isOverview(value: unknown): value is DashboardOverview {
  return (
    typeof value === 'object' && value !== null && 'tasks' in value && Array.isArray(value.tasks)
  );
}
