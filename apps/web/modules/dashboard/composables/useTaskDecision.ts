import type { RpcRouter, TaskDetail } from '@code-zero/api';
import type { RouterClient } from '@orpc/server';
import { useQuery } from '@tanstack/vue-query';
import { useNuxtApp } from 'nuxt/app';
import {
  computed,
  readonly,
  ref,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue';

import {
  decisionFailure,
  decisionView,
  type DecisionFailure,
  type DecisionView,
} from '../utils/decision.js';
import { useDashboardOverview } from './useDashboardOverview.js';

/** The query key of one Task detail, so another task can invalidate it. */
export function taskDetailKey(id: string | undefined): readonly unknown[] {
  return ['tasks', 'detail', id];
}

export interface TaskDecisionState {
  /** `tasks.get` failed and no earlier answer exists: the Inspector says so. */
  loadFailed: ComputedRef<boolean>;
  detail: ComputedRef<TaskDetail | undefined>;
  view: ComputedRef<DecisionView>;
  pending: Readonly<Ref<boolean>>;
  failure: Readonly<Ref<DecisionFailure | null>>;
  decide(input: { decision: 'approved' | 'rejected'; comment: string }): Promise<void>;
}

/**
 * One Task as `tasks.get` answers it, and the decision on it.
 *
 * The detail is refetched when the overview's `updatedAt` of that Task changes, and after every
 * `decide`, success or failure: the refetch, not the error, tells whether an Approval exists.
 * After a `conflict` a recorded Approval shows with no error; a Task still `Open` keeps the
 * `conflict` failure, so the bar asks to try again and the controls are enabled.
 */
export function useTaskDecision(taskId: MaybeRefOrGetter<string | undefined>): TaskDecisionState {
  // The app's Nuxt types do not cover `modules/*\/composables`, so the plugin's client reads as
  // `unknown` here; both plugins provide exactly this shape.
  // oxlint-disable-next-line no-unsafe-type-assertion -- see above
  const client = useNuxtApp().$orpc as RouterClient<RpcRouter>;
  const { overview } = useDashboardOverview();

  // The answer is wrapped: `tasks.get` answers `undefined` for a Task out of scope, and a query
  // may not resolve to `undefined`.
  const query = useQuery({
    queryKey: computed(() => taskDetailKey(toValue(taskId))),
    retry: false,
    queryFn: async () => ({ detail: await client.tasks.get({ id: toValue(taskId) ?? '' }) }),
    enabled: computed(() => toValue(taskId) !== undefined),
  });

  const detail = computed(() =>
    toValue(taskId) === undefined ? undefined : query.data.value?.detail,
  );
  const loadFailed = computed(() => query.isError.value && detail.value === undefined);
  const view = computed<DecisionView>(() =>
    detail.value === undefined ? { _tag: 'None' } : decisionView(detail.value),
  );

  const pending = ref(false);
  const failure = ref<DecisionFailure | null>(null);

  const updatedAt = computed(
    () => overview.value.tasks.find((task) => task.id === toValue(taskId))?.updatedAt,
  );
  watch(
    () => ({ id: toValue(taskId), at: updatedAt.value }),
    (next, previous) => {
      // A new selection fetches by itself; only a change of the same Task needs a refetch.
      if (next.id === previous.id && next.at !== previous.at) void query.refetch();
    },
  );
  // A failure belongs to the Task it was about.
  watch(
    () => toValue(taskId),
    () => {
      failure.value = null;
    },
  );

  async function decide(input: {
    decision: 'approved' | 'rejected';
    comment: string;
  }): Promise<void> {
    const id = toValue(taskId);
    if (id === undefined || pending.value) return;
    pending.value = true;
    failure.value = null;
    try {
      await client.approvals.decide({
        taskId: id,
        decision: input.decision,
        ...(input.comment === '' ? {} : { comment: input.comment }),
      });
    } catch (error) {
      failure.value = decisionFailure(error);
    }
    await query.refetch();
    // The Task shows its recorded Approval: the decision stands, whatever the call answered.
    if (view.value._tag === 'Recorded') failure.value = null;
    pending.value = false;
  }

  return {
    detail,
    loadFailed,
    view,
    pending: readonly(pending),
    failure: readonly(failure),
    decide,
  };
}
