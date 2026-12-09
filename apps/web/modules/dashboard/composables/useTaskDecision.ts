import type { RpcRouter, TaskDetail } from '@code-zero/api';
import type { RouterClient } from '@orpc/server';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { useNuxtApp } from 'nuxt/app';
import { computed, ref, toValue, watch, type ComputedRef, type MaybeRefOrGetter } from 'vue';

import {
  decisionFailure,
  isTaskGone,
  decisionView,
  type DecisionFailure,
  type DecisionView,
} from '../utils/decision.js';
import { useDashboardOverview } from './useDashboardOverview.js';

/** The query key of one Task detail, so another task can invalidate it. */
export function taskDetailKey(id: string | undefined): readonly unknown[] {
  return ['tasks', 'detail', id];
}

type Decision = 'approved' | 'rejected';

export interface TaskDecisionState {
  /** `tasks.get` failed and no earlier answer exists: the Inspector says so. */
  loadFailed: ComputedRef<boolean>;
  /** The control plane answered that no such Task is readable: `undefined`, or `BAD_REQUEST`. */
  notFound: ComputedRef<boolean>;
  detail: ComputedRef<TaskDetail | undefined>;
  view: ComputedRef<DecisionView>;
  /** The decision in flight for the shown Task, so only its button spins. */
  pending: ComputedRef<Decision | null>;
  failure: ComputedRef<DecisionFailure | null>;
  decide(input: { decision: Decision; comment: string }): Promise<void>;
}

/**
 * One Task as `tasks.get` answers it, and the decision on it.
 *
 * The detail is refetched when the overview's `updatedAt` of that Task changes, and after every
 * `decide`, success or failure: the refetch, not the error, tells whether an Approval exists. The
 * refetch targets the Task that was decided, and the overview is refetched too, so the strip does
 * not wait for the live stream. A refetch that fails shows the load failure: the server may have
 * committed. `pending` and `failure` belong to the Task they were raised for and show only while
 * that Task is selected.
 * After a `conflict` a recorded Approval shows with no error; a Task still `Open` keeps the
 * `conflict` failure, so the bar asks to try again and the controls are enabled.
 */
export function useTaskDecision(taskId: MaybeRefOrGetter<string | undefined>): TaskDecisionState {
  // The app's Nuxt types do not cover `modules/*\/composables`, so the plugin's client reads as
  // `unknown` here; both plugins provide exactly this shape.
  // oxlint-disable-next-line no-unsafe-type-assertion -- see above
  const client = useNuxtApp().$orpc as RouterClient<RpcRouter>;
  const { overview, refresh } = useDashboardOverview();
  const queryClient = useQueryClient();

  // The answer is wrapped: `tasks.get` answers `undefined` for a Task out of scope, and a query
  // may not resolve to `undefined`.
  const query = useQuery({
    queryKey: computed(() => taskDetailKey(toValue(taskId))),
    retry: false,
    // The id comes from the key: a refetch of another Task's entry must fetch that Task.
    queryFn: async ({ queryKey }) => ({
      detail: await client.tasks.get({ id: String(queryKey[2]) }),
    }),
    enabled: computed(() => toValue(taskId) !== undefined),
  });

  const detail = computed(() =>
    toValue(taskId) === undefined ? undefined : query.data.value?.detail,
  );
  const loadFailed = computed(() => query.isError.value && detail.value === undefined);
  const notFound = computed(
    () =>
      toValue(taskId) !== undefined &&
      ((query.isSuccess.value && query.data.value?.detail === undefined) ||
        (query.isError.value && isTaskGone(query.error.value))),
  );
  const view = computed<DecisionView>(() =>
    detail.value === undefined ? { _tag: 'None' } : decisionView(detail.value),
  );

  // Keyed by Task id: an answer for a Task the reader has left must not land on the next one.
  const pendingBy = ref<Readonly<Record<string, Decision>>>({});
  const failureBy = ref<Readonly<Record<string, DecisionFailure>>>({});
  const pending = computed(() => pendingBy.value[toValue(taskId) ?? ''] ?? null);
  const failure = computed(() => failureBy.value[toValue(taskId) ?? ''] ?? null);

  function setFailure(id: string, next: DecisionFailure | null): void {
    const { [id]: _dropped, ...rest } = failureBy.value;
    failureBy.value = next === null ? rest : { ...rest, [id]: next };
  }

  const updatedAt = computed(
    () => overview.value.tasks.find((task) => task.id === toValue(taskId))?.updatedAt,
  );
  watch(
    () => ({ id: toValue(taskId), at: updatedAt.value }),
    (next, previous) => {
      // A new selection fetches by itself; only a change of the same Task needs a refetch.
      // `cancelRefetch: false` joins a fetch in flight, so a decision's own refetch is not cut short.
      if (next.id === previous.id && next.at !== previous.at)
        void query.refetch({ cancelRefetch: false });
    },
  );
  // A failure shows while its Task is selected. Leaving a Task clears it; a decision still in
  // flight for that Task can raise a new one, which shows on return.
  watch(
    () => toValue(taskId),
    (_next, previous) => {
      if (previous !== undefined) setFailure(previous, null);
    },
  );

  async function decide(input: { decision: Decision; comment: string }): Promise<void> {
    const id = toValue(taskId);
    if (id === undefined || pendingBy.value[id] !== undefined) return;
    pendingBy.value = { ...pendingBy.value, [id]: input.decision };
    setFailure(id, null);
    try {
      try {
        await client.approvals.decide({
          taskId: id,
          decision: input.decision,
          ...(input.comment === '' ? {} : { comment: input.comment }),
        });
      } catch (error) {
        setFailure(id, decisionFailure(error));
      }
      // The decided Task first, not the current selection. The overview follows, in case the
      // stream is down; it comes second, so its new `updatedAt` cannot cancel this refetch.
      const key = taskDetailKey(id);
      await queryClient.refetchQueries({ queryKey: key, exact: true }, { cancelRefetch: false });
      const state = queryClient.getQueryState<{ detail: TaskDetail | undefined }>(key);
      const recorded =
        state?.data?.detail !== undefined && decisionView(state.data.detail)._tag === 'Recorded';
      if (state?.status === 'error') setFailure(id, 'unconfirmed');
      // The Task shows its recorded Approval: the decision stands, whatever the call answered.
      else if (recorded) setFailure(id, null);
      await refresh();
    } finally {
      const { [id]: _done, ...rest } = pendingBy.value;
      pendingBy.value = rest;
    }
  }

  return {
    detail,
    loadFailed,
    notFound,
    view,
    pending,
    failure,
    decide,
  };
}
