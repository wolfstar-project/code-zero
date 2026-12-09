import type { DashboardOverview, TaskDetail } from '@code-zero/api';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { ORPCError } from '@orpc/client';
import { useQueryClient } from '@tanstack/vue-query';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from 'nuxt/app';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import TaskPage from '~/pages/(dashboard)/tasks/[id].vue';

const ID = 'cz_alpha_0001';

const DETAIL: TaskDetail = {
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
      url: 'https://example.test',
    },
  },
  result: {
    id: ID,
    state: 'needs-human',
    verdict: 'accepted',
    verified: true,
    findings: [
      {
        id: 'cz_lead',
        title: 'Refresh token read before check',
        explanation: '',
        severity: 'high',
        confidence: 0.8,
        valid: true,
        evidence: [],
        files: [],
        location: null,
        verdict: 'accepted',
        rejectionReasons: [],
      },
    ],
    changeRisk: 'behavioral',
    plan: [],
    acceptanceCriteria: [],
    checks: [],
    changedFiles: [],
    attempts: 1,
    events: [],
    usage: {
      modelCalls: 1,
      inputTokens: 10,
      outputTokens: 10,
      totalTokens: 20,
      latencyMs: 1,
      costUsd: 0,
      models: {},
    },
    runner: { kind: 'container', isolated: true, writable: false, network: 'restricted' },
    summary: 'Summary.',
  },
  primaryFindingId: 'cz_lead',
  decision: { _tag: 'Open' },
  fileChanges: [],
};

const OVERVIEW_KEY = ['task-page-spec', 'overview'];
const OVERVIEW: DashboardOverview = {
  tasks: [],
  active: 0,
  queued: 0,
  awaitingApproval: 0,
  totalTokens: 0,
  costUsd: 0,
};

const state = vi.hoisted(() => ({ id: 'cz_alpha_0001' }));
const get = vi.fn<(input: { id: string }) => Promise<TaskDetail | undefined>>();
const showErrorMock = vi.hoisted(() => vi.fn<(error: unknown) => void>());

const fakes = {
  $orpc: { tasks: { get }, approvals: { decide: vi.fn() } },
  $orpcQuery: {
    dashboard: {
      overview: {
        queryOptions: () => ({ queryKey: OVERVIEW_KEY, queryFn: () => Promise.resolve(OVERVIEW) }),
      },
    },
  },
};

// The plugin provides both clients as read-only getters, so the app is wrapped instead.
mockNuxtImport('useNuxtApp', (original) => () => {
  const app = original();
  return new Proxy(app, {
    get: (target, key, receiver) =>
      key === '$orpc' || key === '$orpcQuery' ? fakes[key] : Reflect.get(target, key, receiver),
  });
});
mockNuxtImport('useRoute', () => () => ({ params: { id: state.id }, path: `/tasks/${state.id}` }));
mockNuxtImport('showError', () => showErrorMock);

function queryClient() {
  return useNuxtApp().vueApp.runWithContext(() => useQueryClient());
}

async function mountPage() {
  const wrapper = await mountSuspended(TaskPage);
  await flushPromises();
  return wrapper;
}

describe('Task page', () => {
  beforeEach(() => {
    state.id = ID;
    get.mockReset().mockResolvedValue(DETAIL);
    showErrorMock.mockReset();
    queryClient().clear();
    queryClient().setQueryData(OVERVIEW_KEY, OVERVIEW);
  });

  it('shows the Task and no error', async () => {
    const wrapper = await mountPage();

    expect(wrapper.find('h1').text()).toBe('Refresh tokens on session resume');
    expect(wrapper.text()).toContain('Findings');
    expect(showErrorMock).not.toHaveBeenCalled();
  });

  it('names the Task in the document title', async () => {
    await mountPage();

    await vi.waitFor(() => {
      expect(document.title).toBe('Refresh tokens on session resume · Code Zero');
    });
  });

  it('shows the not-found page for a Task the control plane does not hold', async () => {
    get.mockResolvedValue(undefined);

    await mountPage();

    expect(showErrorMock).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  });

  it('shows the not-found page when the id is refused as BAD_REQUEST', async () => {
    get.mockRejectedValue(new ORPCError('BAD_REQUEST'));

    await mountPage();

    expect(showErrorMock).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  });

  it('says the Task did not load, without the not-found page, for another failure', async () => {
    get.mockRejectedValue(new ORPCError('INTERNAL_SERVER_ERROR', { message: 'secret detail' }));

    const wrapper = await mountPage();

    expect(showErrorMock).not.toHaveBeenCalled();
    expect(wrapper.find('[role="alert"]').text()).toBe('The Task did not load. Refresh the page.');
    expect(wrapper.text()).not.toContain('secret detail');
  });

  it('drops the Task when the Organization switch removes it from scope', async () => {
    const wrapper = await mountPage();
    expect(wrapper.find('h1').text()).toBe('Refresh tokens on session resume');
    // The new scope no longer holds the Task. `setActive` resets every query, as this does.
    get.mockResolvedValue(undefined);

    await queryClient().resetQueries();
    await flushPromises();

    expect(showErrorMock).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  });
});
