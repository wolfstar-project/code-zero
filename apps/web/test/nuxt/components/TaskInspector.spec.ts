import type { DashboardOverview, TaskApproval, TaskDetail } from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { ORPCError } from '@orpc/client';
import { useQueryClient } from '@tanstack/vue-query';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from 'nuxt/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TaskInspector from '~~/modules/dashboard/components/task/Inspector.vue';

const ID = 'cz_alpha_0001';

const OPEN: TaskDetail = {
  id: ID,
  repository: 'acme/api',
  status: 'needs-human',
  createdAt: '2026-08-09T09:00:00.000Z',
  updatedAt: '2026-08-09T10:00:00.000Z',
  mode: 'suggest',
  events: [
    {
      state: 'reviewing',
      message: 'Waiting for a human decision',
      timestamp: '2026-08-09T10:00:00.000Z',
    },
  ],
  subject: {
    _tag: 'PullRequest',
    provider: 'github',
    owner: 'acme',
    repo: 'api',
    number: 482,
    details: {
      title: 'Refresh tokens on session resume',
      author: 'octo',
      url: 'https://example.test/pr/482',
    },
  },
  result: {
    id: ID,
    state: 'needs-human',
    verdict: 'accepted',
    verified: true,
    findings: [
      finding('cz_minor', 'low', 'inconclusive', 'Session TTL constant'),
      finding('cz_lead', 'high', 'accepted', 'Refresh token read before check'),
    ],
    changeRisk: 'behavioral',
    plan: [],
    acceptanceCriteria: [],
    checks: [
      // The exit code says pass and the server says fail: the Inspector shows the server's word.
      {
        kind: 'test',
        command: 'aube test',
        exitCode: 0,
        stdout: '',
        stderr: '',
        durationMs: 41_200,
        outcome: 'fail',
      },
      {
        kind: null,
        command: 'aube run lint',
        exitCode: 0,
        stdout: '',
        stderr: '',
        durationMs: 12_800,
        outcome: 'pass',
      },
    ],
    changedFiles: [],
    attempts: 2,
    events: [],
    usage: {
      modelCalls: 2,
      inputTokens: 40_000,
      outputTokens: 8_210,
      totalTokens: 48_210,
      latencyMs: 8_000,
      costUsd: 0.12,
      models: {},
    },
    runner: { kind: 'container', isolated: true, writable: false, network: 'restricted' },
    summary: 'resumeSession reads the refresh token before it checks the session.',
  },
  primaryFindingId: 'cz_lead',
  decision: { _tag: 'Open' },
  fileChanges: [],
};

function finding(
  id: string,
  severity: 'low' | 'high',
  verdict: 'accepted' | 'inconclusive',
  title: string,
): NonNullable<TaskDetail['result']>['findings'][number] {
  return {
    id,
    title,
    explanation: '',
    severity,
    confidence: 0.8,
    valid: verdict === 'accepted',
    evidence: [],
    files: [],
    location: null,
    verdict,
    rejectionReasons: [],
  };
}

const RECORDED: TaskApproval = {
  decision: 'approved',
  actor: 'Mara Okafor',
  comment: 'Checked the diff.',
  decidedAt: '2026-08-09T11:00:00.000Z',
};

const OVERVIEW_KEY = ['inspector-spec', 'overview'];
const OVERVIEW: DashboardOverview = {
  tasks: [OPEN],
  active: 0,
  queued: 0,
  awaitingApproval: 1,
  totalTokens: 0,
  costUsd: 0,
};

const get = vi.fn<(input: { id: string }) => Promise<TaskDetail | undefined>>();
const decide = vi.fn<(input: Record<string, unknown>) => Promise<unknown>>();
const fetchOverview = vi.fn<() => void>();

const fakes = {
  $orpc: { tasks: { get }, approvals: { decide } },
  $orpcQuery: {
    dashboard: {
      overview: {
        queryOptions: () => ({
          queryKey: OVERVIEW_KEY,
          queryFn: () => {
            fetchOverview();
            return Promise.resolve(OVERVIEW);
          },
        }),
      },
    },
  },
};

// The plugin provides both clients as read-only getters, so the app is wrapped instead: the specs
// answer `tasks.get` and `approvals.decide` themselves and the router is never reached.
mockNuxtImport('useNuxtApp', (original) => () => {
  const app = original();
  return new Proxy(app, {
    get: (target, key, receiver) =>
      key === '$orpc' || key === '$orpcQuery' ? fakes[key] : Reflect.get(target, key, receiver),
  });
});

function overviewClient() {
  const app = useNuxtApp();
  return app.vueApp.runWithContext(() => useQueryClient());
}

async function mountInspector() {
  const wrapper = await mountSuspended(TaskInspector, { props: { taskId: ID } });
  await flushPromises();
  return wrapper;
}

type Wrapper = Awaited<ReturnType<typeof mountInspector>>;

function button(wrapper: Wrapper, name: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text() === name);
  if (found === undefined) throw new Error(`No button named ${name}`);
  return found;
}

describe('TaskInspector', () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue(OPEN);
    decide.mockReset().mockResolvedValue(undefined);
    fetchOverview.mockReset();
    overviewClient().clear();
    overviewClient().setQueryData(OVERVIEW_KEY, OVERVIEW);
  });

  it('links to the Task page of the shown Task', async () => {
    const wrapper = await mountInspector();

    const link = wrapper.findAll('a').find((candidate) => candidate.text() === 'Open Task page');
    expect(link?.attributes('href')).toBe(`/tasks/${ID}`);
  });

  it('refetches when the overview updatedAt of the shown Task changes, and not for another Task', async () => {
    await mountInspector();
    expect(get).toHaveBeenCalledTimes(1);

    const other = { ...OPEN, id: 'cz_other', updatedAt: '2026-08-09T12:00:00.000Z' };
    overviewClient().setQueryData(OVERVIEW_KEY, { ...OVERVIEW, tasks: [OPEN, other] });
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(1);

    overviewClient().setQueryData(OVERVIEW_KEY, {
      ...OVERVIEW,
      tasks: [{ ...OPEN, updatedAt: '2026-08-09T12:30:00.000Z' }, other],
    });
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('refetches after a decision that succeeded', async () => {
    const wrapper = await mountInspector();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('refetches the overview after a decision, so the strip does not wait for the stream', async () => {
    const wrapper = await mountInspector();
    const before = fetchOverview.mock.calls.length;

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(fetchOverview.mock.calls.length).toBeGreaterThan(before);
  });

  it('refetches the overview after a CONFLICT too', async () => {
    decide.mockRejectedValue(new ORPCError('CONFLICT'));
    const wrapper = await mountInspector();
    const before = fetchOverview.mock.calls.length;

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(fetchOverview.mock.calls.length).toBeGreaterThan(before);
  });

  it('does not claim nothing changed when the refetch after a decision fails', async () => {
    get.mockResolvedValueOnce(OPEN).mockRejectedValue(new ORPCError('INTERNAL_SERVER_ERROR'));
    decide.mockRejectedValue(new ORPCError('INTERNAL_SERVER_ERROR'));
    const wrapper = await mountInspector();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toBe('The Task did not load. Refresh the page.');
    expect(wrapper.text()).not.toContain('Nothing changed');
  });

  it('spins only the button of the decision in flight', async () => {
    decide.mockReturnValue(new Promise(() => undefined));
    const wrapper = await mountInspector();

    await button(wrapper, 'Reject').trigger('click');
    await flushPromises();

    expect(button(wrapper, 'Reject').attributes('aria-busy')).toBe('true');
    expect(button(wrapper, 'Approve').attributes('aria-busy')).toBeUndefined();
    expect(button(wrapper, 'Approve').attributes('disabled')).toBeDefined();
  });

  describe('when the selection changes before the answer', () => {
    const OTHER_ID = 'cz_other';

    it('shows B no pending decision and no error of A, and refetches A', async () => {
      get.mockImplementation(({ id }) =>
        Promise.resolve(id === ID ? OPEN : { ...OPEN, id: OTHER_ID }),
      );
      let fail: (error: unknown) => void = () => undefined;
      decide.mockReturnValue(
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
      );
      const wrapper = await mountInspector();

      await button(wrapper, 'Approve').trigger('click');
      await wrapper.setProps({ taskId: OTHER_ID });
      await flushPromises();
      const before = get.mock.calls.filter(([input]) => input.id === ID).length;

      fail(new ORPCError('FORBIDDEN'));
      await flushPromises();

      expect(wrapper.find('[role="alert"]').exists()).toBe(false);
      expect(button(wrapper, 'Approve').attributes('aria-busy')).toBeUndefined();
      expect(button(wrapper, 'Approve').attributes('disabled')).toBeUndefined();
      expect(get.mock.calls.filter(([input]) => input.id === ID).length).toBeGreaterThan(before);
    });
  });

  it('keeps the refusal visible when the refetch removes the bar', async () => {
    get.mockResolvedValueOnce(OPEN).mockResolvedValue({
      ...OPEN,
      status: 'completed',
      decision: { _tag: 'Closed', reason: 'not-awaiting-review' },
    });
    decide.mockRejectedValue(new ORPCError('PRECONDITION_FAILED'));
    const wrapper = await mountInspector();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.find('[role="alert"]').text()).toBe('This Task no longer waits for a decision.');
  });

  it('says so when the Task did not load, without the server message', async () => {
    get.mockRejectedValue(new ORPCError('INTERNAL_SERVER_ERROR', { message: 'db down' }));
    const wrapper = await mountInspector();

    expect(wrapper.find('[role="alert"]').text()).toBe('The Task did not load. Refresh the page.');
    expect(wrapper.text()).not.toContain('db down');
  });

  it('records nothing when the form is submitted without a button', async () => {
    const wrapper = await mountInspector();

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(decide).not.toHaveBeenCalled();
  });

  it('shows state, title, repository, pull request, Mode and the facts grid', async () => {
    const wrapper = await mountInspector();
    const text = wrapper.text();

    expect(text).toContain('needs you');
    expect(text).toContain('Refresh tokens on session resume');
    expect(text).toContain('acme/api · pull request #482 · Mode suggest');
    expect(text).toContain('Attempts');
    expect(text).toContain('48,210');
    expect(text).toContain('resumeSession reads the refresh token');
  });

  it('leads with the Finding the server names and labels each Check by its outcome', async () => {
    const wrapper = await mountInspector();
    const titles = wrapper.findAll('li').map((item) => item.text());

    expect(titles[0]).toContain('Refresh token read before check');
    expect(titles[1]).toContain('Session TTL constant');
    expect(titles[2]).toMatch(/^fail\s*test/u);
    expect(titles[3]).toMatch(/^pass\s*aube run lint/u);
  });

  it('approves with the typed comment', async () => {
    const wrapper = await mountInspector();

    await wrapper.find('textarea').setValue('  Verified against the checks.  ');
    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(decide).toHaveBeenCalledExactlyOnceWith({
      taskId: ID,
      decision: 'approved',
      comment: 'Verified against the checks.',
    });
  });

  it('rejects without a comment field when none was typed', async () => {
    const wrapper = await mountInspector();

    await button(wrapper, 'Reject').trigger('click');
    await flushPromises();

    expect(decide).toHaveBeenCalledExactlyOnceWith({ taskId: ID, decision: 'rejected' });
  });

  it('limits the comment to the length the server accepts', async () => {
    const wrapper = await mountInspector();

    expect(wrapper.find('textarea').attributes('maxlength')).toBe('2000');
  });

  it('disables Approve and Reject for a member and says who decides', async () => {
    get.mockResolvedValue({ ...OPEN, decision: { _tag: 'Closed', reason: 'role' } });
    const wrapper = await mountInspector();

    expect(button(wrapper, 'Approve').attributes('disabled')).toBeDefined();
    expect(button(wrapper, 'Reject').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('Owners and admins decide');

    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(decide).not.toHaveBeenCalled();
  });

  it('shows the recorded Approval after a CONFLICT', async () => {
    get.mockResolvedValueOnce(OPEN).mockResolvedValue({
      ...OPEN,
      approval: RECORDED,
      decision: { _tag: 'Decided', approval: RECORDED },
    });
    decide.mockRejectedValue(new ORPCError('CONFLICT'));
    const wrapper = await mountInspector();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Approved · Mara Okafor');
    expect(wrapper.text()).toContain('Checked the diff.');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.findAll('button')).toHaveLength(0);
  });

  it('asks to try again after a CONFLICT that recorded nothing', async () => {
    decide.mockRejectedValue(new ORPCError('CONFLICT'));
    const wrapper = await mountInspector();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toBe(
      'Another decision is in progress. Try again.',
    );
    expect(button(wrapper, 'Approve').attributes('disabled')).toBeUndefined();
    expect(button(wrapper, 'Reject').attributes('disabled')).toBeUndefined();
  });

  it('never shows the server message of a refusal', async () => {
    decide.mockRejectedValue(new ORPCError('FORBIDDEN', { message: 'Secret internal reason' }));
    const wrapper = await mountInspector();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('You may not decide this Task.');
    expect(wrapper.text()).not.toContain('Secret internal reason');
  });

  it('hides Findings, Checks and summary for a Task with no result', async () => {
    const { result: _result, ...bare } = OPEN;
    get.mockResolvedValue({
      ...bare,
      status: 'queued',
      primaryFindingId: null,
      decision: { _tag: 'Closed', reason: 'not-awaiting-review' },
    });
    const wrapper = await mountInspector();
    const text = wrapper.text();

    expect(text).not.toContain('Findings');
    expect(text).not.toContain('Checks');
    expect(text).not.toContain('Summary');
    expect(wrapper.find('form').exists()).toBe(false);
  });
});
