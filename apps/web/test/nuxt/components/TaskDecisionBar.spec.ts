import type { DashboardOverview, TaskApproval, TaskDetail } from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { ORPCError } from '@orpc/client';
import { useQueryClient } from '@tanstack/vue-query';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from 'nuxt/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import DecisionBar from '~~/modules/dashboard/components/task/DecisionBar.vue';

import { CzToastViewport } from '#components';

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

const OVERVIEW_KEY = ['bar-spec', 'overview'];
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

async function mountBar() {
  // The app's layout holds the one toast viewport; the bar toasts into it.
  const wrapper = await mountSuspended(
    {
      render: () =>
        h(CzToastViewport, { label: 'Notifications' }, () => h(DecisionBar, { taskId: ID })),
    },
    { attachTo: document.body },
  );
  await flushPromises();
  return wrapper;
}

type Wrapper = Awaited<ReturnType<typeof mountBar>>;

function button(wrapper: Wrapper, name: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text() === name);
  if (found === undefined) throw new Error(`No button named ${name}`);
  return found;
}

describe('TaskDecisionBar', () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue(OPEN);
    decide.mockReset().mockResolvedValue(undefined);
    fetchOverview.mockReset();
    overviewClient().clear();
    overviewClient().setQueryData(OVERVIEW_KEY, OVERVIEW);
  });

  it('restates the result before the decision', async () => {
    const wrapper = await mountBar();
    const text = wrapper.text();

    expect(text).toContain('1 Finding accepted, 1 inconclusive. 1 of 2 Checks pass.');
    expect(text).toContain('Your decision goes to the Audit log with your name.');
  });

  it('counts every Finding in the sentence, with plural forms', async () => {
    const lead = OPEN.result;
    if (lead === undefined) throw new Error('fixture has no result');
    get.mockResolvedValue({
      ...OPEN,
      result: {
        ...lead,
        findings: [
          finding('a', 'high', 'accepted', 'A'),
          finding('b', 'high', 'accepted', 'B'),
          finding('c', 'low', 'inconclusive', 'C'),
        ],
        checks: lead.checks.map((check) => ({ ...check, outcome: 'pass' as const })),
      },
    });
    const wrapper = await mountBar();

    expect(wrapper.text()).toContain('2 Findings accepted, 1 inconclusive. 2 of 2 Checks pass.');
  });

  it('leaves out the Checks sentence when no Check ran', async () => {
    const lead = OPEN.result;
    if (lead === undefined) throw new Error('fixture has no result');
    get.mockResolvedValue({
      ...OPEN,
      result: { ...lead, findings: [finding('c', 'low', 'inconclusive', 'C')], checks: [] },
    });
    const wrapper = await mountBar();

    expect(wrapper.text()).toContain('0 Findings accepted, 1 inconclusive.');
    expect(wrapper.text()).not.toMatch(/Checks? pass/u);
  });

  it('approves once and shows the recorded Approval', async () => {
    get.mockResolvedValueOnce(OPEN).mockResolvedValue({
      ...OPEN,
      approval: RECORDED,
      decision: { _tag: 'Decided', approval: RECORDED },
    });
    const wrapper = await mountBar();

    await wrapper.find('textarea').setValue('  Checked the diff.  ');
    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(decide).toHaveBeenCalledExactlyOnceWith({
      taskId: ID,
      decision: 'approved',
      comment: 'Checked the diff.',
    });
    expect(wrapper.text()).toContain('Approved · Mara Okafor');
    expect(wrapper.text()).toContain('Checked the diff.');
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('Decision recorded');
    });
  });

  it('moves focus to the recorded decision, which a screen reader announces', async () => {
    get.mockResolvedValueOnce(OPEN).mockResolvedValue({
      ...OPEN,
      approval: RECORDED,
      decision: { _tag: 'Decided', approval: RECORDED },
    });
    const wrapper = await mountBar();
    const approve = button(wrapper, 'Approve');
    approve.element.focus();

    await approve.trigger('click');
    await flushPromises();

    const recorded = wrapper.find('[role="status"]');
    expect(recorded.text()).toContain('Approved · Mara Okafor');
    expect(document.activeElement).toBe(recorded.element);
    wrapper.unmount();
  });

  it('returns focus to the clicked button after a failed decision', async () => {
    // A disabled control loses focus in the browser; the mock does the same.
    decide.mockImplementation(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      return Promise.reject(new ORPCError('INTERNAL_SERVER_ERROR'));
    });
    const wrapper = await mountBar();
    const reject = button(wrapper, 'Reject');
    reject.element.focus();

    await reject.trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(document.activeElement).toBe(button(wrapper, 'Reject').element);
    wrapper.unmount();
  });

  it('names the bar as a region', async () => {
    const wrapper = await mountBar();

    expect(wrapper.find('[role="region"]').attributes('aria-label')).toBe('Decision on this Task');
    wrapper.unmount();
  });

  it('limits the comment to the length the server accepts', async () => {
    const wrapper = await mountBar();

    expect(wrapper.find('textarea').attributes('maxlength')).toBe('2000');
  });

  it('keeps the controls disabled for a member and never calls decide', async () => {
    get.mockResolvedValue({ ...OPEN, decision: { _tag: 'Closed', reason: 'role' } });
    const wrapper = await mountBar();

    expect(button(wrapper, 'Approve').attributes('disabled')).toBeDefined();
    expect(button(wrapper, 'Reject').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('Owners and admins decide.');

    await button(wrapper, 'Approve').trigger('click');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(decide).not.toHaveBeenCalled();
  });

  it('says who decides a Task with no Organization', async () => {
    get.mockResolvedValue({ ...OPEN, decision: { _tag: 'Closed', reason: 'administrators-only' } });
    const wrapper = await mountBar();

    expect(wrapper.text()).toContain('Only app administrators decide a Task with no Organization.');
  });

  it('shows the recorded Approval to a member after another Member decided', async () => {
    get.mockResolvedValue({
      ...OPEN,
      approval: RECORDED,
      decision: { _tag: 'Closed', reason: 'role' },
    });
    const wrapper = await mountBar();

    expect(wrapper.text()).toContain('Approved · Mara Okafor');
    expect(wrapper.findAll('button')).toHaveLength(0);
  });

  it('shows the recorded Approval when the server answers CONFLICT', async () => {
    get.mockResolvedValueOnce(OPEN).mockResolvedValue({
      ...OPEN,
      approval: RECORDED,
      decision: { _tag: 'Decided', approval: RECORDED },
    });
    decide.mockRejectedValue(new ORPCError('CONFLICT'));
    const wrapper = await mountBar();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Approved · Mara Okafor');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    const names = wrapper.findAll('button').map((candidate) => candidate.text());
    expect(names).not.toContain('Approve');
    expect(names).not.toContain('Reject');
  });

  it('asks to try again when CONFLICT recorded nothing', async () => {
    decide.mockRejectedValue(new ORPCError('CONFLICT'));
    const wrapper = await mountBar();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toBe(
      'Another decision is in progress. Try again.',
    );
    expect(button(wrapper, 'Approve').attributes('disabled')).toBeUndefined();
    expect(button(wrapper, 'Reject').attributes('disabled')).toBeUndefined();
  });

  it('says the deployment cannot record decisions on NOT_IMPLEMENTED', async () => {
    decide.mockRejectedValue(new ORPCError('NOT_IMPLEMENTED'));
    const wrapper = await mountBar();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toBe(
      'This deployment cannot record decisions yet.',
    );
  });

  it('offers no undo after a decision', async () => {
    get.mockResolvedValue({
      ...OPEN,
      approval: RECORDED,
      decision: { _tag: 'Decided', approval: RECORDED },
    });
    const wrapper = await mountBar();
    const names = wrapper.findAll('button').map((candidate) => candidate.text());

    expect(names).not.toContain('Approve');
    expect(names).not.toContain('Reject');
    expect(names.join(' ')).not.toMatch(/undo/iu);
  });

  it('names the cause when the call fails, and never the server message', async () => {
    decide.mockRejectedValue(new ORPCError('NOT_FOUND', { message: 'row 7 missing' }));
    const wrapper = await mountBar();

    await button(wrapper, 'Approve').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toBe('This Task is no longer visible to you.');
    expect(wrapper.text()).not.toContain('row 7 missing');
  });

  it('renders nothing for a Task that does not wait and has no Approval', async () => {
    get.mockResolvedValue({
      ...OPEN,
      status: 'completed',
      decision: { _tag: 'Closed', reason: 'not-awaiting-review' },
    });
    const wrapper = await mountBar();

    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Audit log');
  });
});
