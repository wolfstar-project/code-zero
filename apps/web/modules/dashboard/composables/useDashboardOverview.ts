import type { DashboardOverview, RpcRouter } from '@code-zero/api';
import type { RouterClient } from '@orpc/server';
import type { createTanstackQueryUtils } from '@orpc/tanstack-query';
import { useQuery } from '@tanstack/vue-query';
import { useNuxtApp, useState } from 'nuxt/app';
import { computed, watchEffect, type ComputedRef } from 'vue';

import { useLiveOverview } from './useLiveOverview.js';

type LiveState = 'live' | 'stale' | 'connecting';

/** The shared state key of the live indicator: the stream writes it, every page reads it. */
const LIVE_KEY = 'dashboard-live';

/** The one shared live state, `connecting` until the stream has carried something. */
function useLiveState() {
  return useState<LiveState>(LIVE_KEY, () => 'connecting');
}

/** What `app/plugins/orpc.*.ts` provide as `$orpcQuery`. */
type OrpcQuery = ReturnType<typeof createTanstackQueryUtils<RouterClient<RpcRouter>>>;

/**
 * The overview query. The app's Nuxt types do not cover `modules/*\/composables`, so the plugin's
 * `$orpcQuery` reads as `unknown` here; both plugins provide this one shape.
 */
function overviewQuery() {
  const { $orpcQuery } = useNuxtApp();
  // oxlint-disable-next-line no-unsafe-type-assertion -- both plugins provide exactly this shape
  return ($orpcQuery as OrpcQuery).dashboard.overview.queryOptions();
}

export interface DashboardOverviewState {
  /** The empty overview until the first answer, so a caller renders a populated shape. */
  overview: ComputedRef<DashboardOverview>;
  /** Whether the first answer has arrived: `overview` is empty before it, and an empty one after. */
  loaded: ComputedRef<boolean>;
  /** The first read failed, so `loaded` is not coming by itself. */
  failed: ComputedRef<boolean>;
  live: ComputedRef<LiveState>;
  refresh: () => Promise<void>;
}

/**
 * What the shell and the pages render before the first response arrives, and after a failed one.
 * A real value rather than a nullable one: an unreachable control plane still gets the shell and
 * zero counters, not a blank screen.
 */
const emptyOverview = (): DashboardOverview => ({
  tasks: [],
  active: 0,
  queued: 0,
  awaitingApproval: 0,
  totalTokens: 0,
  costUsd: 0,
});

/**
 * The aggregate read model, through the typed oRPC client. Every caller shares one query key, so
 * the shell and a page read the same cache entry and cost one request.
 *
 * `useQuery` rather than `useSuspenseQuery`, so the server render does not block on the control
 * plane: the first paint is the shell with zero counters and the data arrives after hydration.
 */
export function useDashboardOverview(): DashboardOverviewState {
  const { data, isError, refetch } = useQuery(overviewQuery());
  const liveState = useLiveState();

  return {
    overview: computed(() => data.value ?? emptyOverview()),
    loaded: computed(() => data.value !== undefined),
    failed: computed(() => isError.value && data.value === undefined),
    live: computed(() => liveState.value),
    refresh: async () => {
      await refetch();
    },
  };
}

/**
 * Opens the live stream once and publishes whether it carries updates. The default layout calls
 * it, so a page never opens a second `EventSource`; pages read the answer through
 * {@link useDashboardOverview}.
 */
export function useDashboardStream(): void {
  const { connected, stale } = useLiveOverview(overviewQuery().queryKey);
  const liveState = useLiveState();
  let wasConnected = false;

  watchEffect(() => {
    if (connected.value) wasConnected = true;
    // `connecting` only until the stream has carried something; a stream that dropped after that
    // is stale, because the rows on screen are no longer followed.
    liveState.value =
      connected.value && !stale.value ? 'live' : wasConnected ? 'stale' : 'connecting';
  });
}
