import type { TaskDetail, TaskDetailCheck, TaskFileChange } from '@code-zero/api';
import type { Finding, TaskEvent } from '@code-zero/shared';
import { mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TaskChecks from '~~/modules/dashboard/components/task/Checks.vue';
import TaskFacts from '~~/modules/dashboard/components/task/Facts.vue';
import TaskFileDiff from '~~/modules/dashboard/components/task/FileDiff.vue';
import TaskFindings from '~~/modules/dashboard/components/task/Findings.vue';
import TaskLog from '~~/modules/dashboard/components/task/Log.vue';
import { fileDiff, type UnavailableViewCode } from '~~/modules/dashboard/utils/diff';

function viewsOf(changes: readonly TaskFileChange[]) {
  return changes.map((change) => fileDiff(change));
}

function finding(overrides: Partial<Finding> & Pick<Finding, 'id' | 'title'>): Finding {
  return {
    explanation: '',
    severity: 'high',
    confidence: 0.8,
    valid: true,
    evidence: [],
    files: [],
    location: null,
    verdict: 'accepted',
    rejectionReasons: [],
    ...overrides,
  };
}

const ACCEPTED = finding({
  id: 'cz_a',
  title: 'Refresh token read before the null check',
  location: { path: 'src/auth/session.ts', startLine: 115, endLine: 115 },
});
const REJECTED = finding({
  id: 'cz_r',
  title: 'Retry loop has no upper limit',
  severity: 'medium',
  verdict: 'rejected',
});
const INCONCLUSIVE = finding({
  id: 'cz_i',
  title: 'Session TTL constant set in two places',
  severity: 'low',
  verdict: 'inconclusive',
  location: { path: 'src/config/auth.ts', startLine: 9, endLine: 9 },
});

const SESSION_CHANGE: TaskFileChange = {
  _tag: 'Modified',
  path: 'src/auth/session.ts',
  before: `${Array.from({ length: 130 }, (_, index) => `line${index + 1}`).join('\n')}\n`,
  after: `${Array.from({ length: 130 }, (_, index) => (index === 114 ? 'changed' : `line${index + 1}`)).join('\n')}\n`,
};

function check(overrides: Partial<TaskDetailCheck>): TaskDetailCheck {
  return {
    kind: 'test',
    command: 'aube test',
    exitCode: 0,
    stdout: '',
    stderr: '',
    durationMs: 41_200,
    outcome: 'pass',
    ...overrides,
  };
}

function taskOf(overrides: Partial<TaskDetail> = {}): TaskDetail {
  return {
    id: 'cz_7f3a91c2',
    repository: 'acme/api',
    status: 'needs-human',
    createdAt: '2026-08-09T09:00:00.000Z',
    updatedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
    mode: 'suggest',
    events: [],
    subject: {
      _tag: 'PullRequest',
      provider: 'github',
      owner: 'acme',
      repo: 'api',
      number: 482,
      details: {
        title: 'Refresh tokens on session resume',
        author: 'dana-k',
        url: 'https://github.com/acme/api/pull/482',
      },
    },
    primaryFindingId: null,
    decision: { _tag: 'Open' },
    fileChanges: [],
    result: {
      id: 'cz_7f3a91c2',
      state: 'needs-human',
      verdict: 'accepted',
      verified: true,
      findings: [],
      changeRisk: 'behavioral',
      plan: [],
      acceptanceCriteria: [],
      checks: [],
      changedFiles: [],
      attempts: 1,
      events: [],
      usage: {
        modelCalls: 1,
        inputTokens: 40_000,
        outputTokens: 8_210,
        totalTokens: 48_210,
        latencyMs: 8_000,
        costUsd: 0.12,
        models: {},
      },
      runner: { kind: 'container', isolated: true, writable: false, network: 'restricted' },
      summary: 'Fix ready.',
    },
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TaskFindings', () => {
  it('lists each Finding with severity, title, file and line, and verdict', async () => {
    const wrapper = await mountSuspended(TaskFindings, {
      props: { findings: [ACCEPTED], primaryId: null },
    });

    const text = wrapper.text();
    expect(text).toContain('high');
    expect(text).toContain('Refresh token read before the null check');
    expect(text).toContain('src/auth/session.ts:115');
    expect(text).toContain('accepted');
  });

  it('leads with the Finding the server names', async () => {
    const wrapper = await mountSuspended(TaskFindings, {
      props: { findings: [ACCEPTED, INCONCLUSIVE, REJECTED], primaryId: 'cz_r' },
    });

    const titles = wrapper.findAll('li').map((row) => row.text());
    expect(titles[0]).toContain('Retry loop has no upper limit');
    expect(titles[1]).toContain('Refresh token read before the null check');
  });

  it('emits the Finding a Member selects', async () => {
    const wrapper = await mountSuspended(TaskFindings, {
      props: { findings: [ACCEPTED, INCONCLUSIVE], primaryId: null },
    });

    await wrapper.findAll('button')[1]?.trigger('click');

    expect(wrapper.emitted('select')).toEqual([['cz_i']]);
  });

  it('renders nothing without Findings', async () => {
    const wrapper = await mountSuspended(TaskFindings, {
      props: { findings: [], primaryId: null },
    });

    expect(wrapper.text()).not.toContain('Findings');
  });
});

describe('TaskFileDiff', () => {
  it('scrolls the diff to the row of the focused line', async () => {
    const scroll = vi.fn();
    // happy-dom has no layout, so it does not implement `scrollIntoView`.
    Element.prototype.scrollIntoView = scroll;
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([SESSION_CHANGE]),
        findings: [ACCEPTED],
        focus: null,
      },
    });
    expect(scroll).not.toHaveBeenCalled();

    await wrapper.setProps({ focus: { path: 'src/auth/session.ts', oldLine: 115 } });
    await nextTickTwice();

    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBeInstanceOf(Element);
    expect((scroll.mock.contexts[0] as Element).getAttribute('data-old-line')).toBe('115');
  });

  it('scrolls to a focus that is already set when the component mounts', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([SESSION_CHANGE]),
        findings: [ACCEPTED],
        focus: { path: 'src/auth/session.ts', oldLine: 115 },
      },
    });
    await nextTickTwice();

    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('says a Modified file is unchanged instead of showing +0 -0', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([{ _tag: 'Modified', path: 'same.ts', before: 'a\nb\n', after: 'a\nb\n' }]),
        findings: [],
        focus: null,
      },
    });

    expect(wrapper.text()).toContain('same.ts');
    expect(wrapper.text()).toContain('The file is unchanged.');
    expect(wrapper.text()).not.toContain('+0');
    expect(wrapper.text()).not.toContain('-0');
  });

  it('shows each file with its counts', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: { views: viewsOf([SESSION_CHANGE]), findings: [], focus: null },
    });

    expect(wrapper.text()).toContain('Proposed fix');
    expect(wrapper.text()).toContain('src/auth/session.ts');
    expect(wrapper.text()).toContain('+1');
    expect(wrapper.text()).toContain('-1');
  });

  it('says so when a Finding has no change, also when it is inconclusive', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([SESSION_CHANGE]),
        findings: [ACCEPTED, INCONCLUSIVE],
        focus: null,
      },
    });

    const notes = wrapper.findAll('[data-finding-note]');
    expect(notes).toHaveLength(1);
    expect(notes[0]?.text()).toContain('src/config/auth.ts:9');
    expect(notes[0]?.text()).toContain('No change');
  });

  it('says "Empty file" for an added file with no content', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([{ _tag: 'Added', path: 'src/empty.ts', after: '' }]),
        findings: [],
        focus: null,
      },
    });

    expect(wrapper.text()).toContain('src/empty.ts');
    expect(wrapper.text()).toContain('Empty file');
    expect(wrapper.find('[data-line]').exists()).toBe(false);
  });

  it('names a change of the final newline instead of a no-op pair', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([{ _tag: 'Modified', path: 'a.ts', before: 'a\nb', after: 'a\nb\n' }]),
        findings: [],
        focus: null,
      },
    });

    expect(wrapper.text()).toContain('A newline was added at the end of the file.');
  });

  it('says why a file cannot be shown', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([{ _tag: 'Unavailable', path: 'logo.png', code: 'binary' }]),
        findings: [],
        focus: null,
      },
    });

    expect(wrapper.text()).toContain('logo.png');
    expect(wrapper.text()).toContain('The file is binary, so it is not shown.');
  });

  it('words every unavailable code and falls back for an unknown one', async () => {
    const code = (value: UnavailableViewCode) =>
      mountSuspended(TaskFileDiff, {
        props: {
          views: [{ _tag: 'Unavailable', path: 'x', code: value }],
          findings: [],
          focus: null,
        },
      }).then((wrapper) => wrapper.text());

    expect(await code('too-large')).toContain('larger than 512 KiB');
    expect(await code('too-complex')).toContain('too large to compare');
    expect(await code('unreadable')).toContain('could not be read');
    // A newer server may send a code this build does not know.
    // oxlint-disable-next-line no-unsafe-type-assertion -- see above
    expect(await code('something-new' as UnavailableViewCode)).toContain(
      'This file cannot be shown.',
    );
  });

  it('shows a change of line endings and never calls the file unchanged', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([
          { _tag: 'Modified', path: 'crlf.ts', before: 'a\r\nb\r\n', after: 'a\nb\n' },
        ]),
        findings: [],
        focus: null,
      },
    });

    expect(wrapper.text()).toContain('The line endings change from CRLF to LF.');
    expect(wrapper.text()).not.toContain('The file is unchanged.');
  });

  it('keeps the newline note when the last line changed too', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: {
        views: viewsOf([{ _tag: 'Modified', path: 'a.ts', before: 'a\nb\n', after: 'a\nc' }]),
        findings: [],
        focus: null,
      },
    });

    expect(wrapper.text()).toContain('The newline at the end of the file was removed.');
  });

  it('renders nothing for a section without data', async () => {
    const wrapper = await mountSuspended(TaskFileDiff, {
      props: { views: viewsOf([]), findings: [ACCEPTED], focus: null },
    });

    expect(wrapper.text()).not.toContain('Proposed fix');
  });
});

async function nextTickTwice(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('TaskChecks', () => {
  it('labels each Check by its outcome and hides an unknown kind', async () => {
    const wrapper = await mountSuspended(TaskChecks, {
      props: {
        checks: [
          // The exit code says pass and the server says fail: the page shows the server's word.
          check({ kind: 'test', command: 'aube test', outcome: 'fail' }),
          check({ kind: null, command: 'aube run lint', durationMs: 12_800 }),
        ],
      },
    });

    const rows = wrapper.findAll('li');
    expect(rows[0]?.text()).toContain('fail');
    expect(rows[0]?.text()).toContain('test');
    expect(rows[0]?.text()).toContain('aube test');
    expect(rows[0]?.text()).toContain('41.2 s');
    expect(rows[1]?.text()).toContain('pass');
    expect(rows[1]?.text()).toContain('aube run lint');
    expect(rows[1]?.find('[data-kind]').exists()).toBe(false);
  });

  it('renders nothing without Checks', async () => {
    const wrapper = await mountSuspended(TaskChecks, { props: { checks: [] } });

    expect(wrapper.text()).not.toContain('Checks');
  });
});

describe('TaskLog', () => {
  const EVENTS: TaskEvent[] = [
    {
      state: 'queued',
      message: 'Queued from pull request #482',
      timestamp: '2026-08-09T14:02:11.000Z',
    },
    {
      state: 'planning',
      message: 'Planned a fix in 2 files',
      timestamp: '2026-08-09T14:03:20.000Z',
    },
    { state: 'reviewing', message: 'Compared the diff', timestamp: '2026-08-09T14:05:19.000Z' },
  ];

  it('lists the step and the message of each event', async () => {
    const wrapper = await mountSuspended(TaskLog, { props: { events: EVENTS } });

    expect(wrapper.text()).toContain('Task log');
    expect(wrapper.findAll('li')).toHaveLength(3);
    expect(wrapper.text()).toContain('planning');
    expect(wrapper.text()).toContain('Planned a fix in 2 files');
  });

  it('shows the step in the page language, also for steps a Task passes through', async () => {
    const wrapper = await mountSuspended(TaskLog, {
      props: {
        events: [
          { state: 'needs-human', message: 'Waiting', timestamp: '2026-08-09T14:05:19.000Z' },
          { state: 'verifying', message: 'Ran the Checks', timestamp: '2026-08-09T14:04:19.000Z' },
        ],
      },
    });

    expect(wrapper.text()).toContain('needs you');
    expect(wrapper.text()).not.toContain('needs-human');
    expect(wrapper.text()).toContain('verifying');
  });

  it('renders nothing without events', async () => {
    const wrapper = await mountSuspended(TaskLog, { props: { events: [] } });

    expect(wrapper.text()).not.toContain('Task log');
  });
});

describe('TaskFacts', () => {
  it('shows the facts of a pull request Task', async () => {
    const wrapper = await mountSuspended(TaskFacts, { props: { task: taskOf() } });

    const text = wrapper.text();
    expect(text).toContain('cz_7f3a91c2');
    expect(text).toContain('acme/api');
    expect(text).toContain('pull request #482 by dana-k');
    expect(text).toContain('Mode suggest');
    expect(text).toContain('1 attempt');
    expect(text).toContain('48,210 tokens');
    expect(text).toContain('4 min');
  });

  it('hides the pull request facts for a Task without a subject', async () => {
    const wrapper = await mountSuspended(TaskFacts, {
      props: { task: taskOf({ subject: undefined, mode: undefined }) },
    });

    expect(wrapper.text()).toContain('acme/api');
    expect(wrapper.text()).not.toContain('pull request');
    expect(wrapper.text()).not.toContain('Mode');
    expect(wrapper.find('a').exists()).toBe(false);
  });

  it('links to GitHub only for a GitHub pull request with details or an issue', async () => {
    const github = await mountSuspended(TaskFacts, { props: { task: taskOf() } });
    const link = github.find('a');
    expect(link.attributes('href')).toBe('https://github.com/acme/api/pull/482');
    expect(link.attributes('rel')).toBe('noopener noreferrer');
    expect(link.text()).toContain('View on GitHub');

    const gitlab = await mountSuspended(TaskFacts, {
      props: {
        task: taskOf({
          subject: {
            _tag: 'PullRequest',
            provider: 'gitlab',
            owner: 'acme',
            repo: 'api',
            number: 9,
            details: {
              title: 'x',
              author: 'y',
              url: 'https://gitlab.com/acme/api/-/merge_requests/9',
            },
          },
        }),
      },
    });
    expect(gitlab.find('a').exists()).toBe(false);

    const noDetails = await mountSuspended(TaskFacts, {
      props: {
        task: taskOf({
          subject: {
            _tag: 'PullRequest',
            provider: 'github',
            owner: 'acme',
            repo: 'api',
            number: 9,
            details: null,
          },
        }),
      },
    });
    expect(noDetails.find('a').exists()).toBe(false);
    expect(noDetails.text()).toContain('pull request #9');

    const issue = await mountSuspended(TaskFacts, {
      props: {
        task: taskOf({
          subject: {
            _tag: 'Issue',
            owner: 'acme',
            repo: 'api',
            number: 12,
            title: 'Sessions expire early',
            url: 'https://github.com/acme/api/issues/12',
          },
        }),
      },
    });
    expect(issue.find('a').attributes('href')).toBe('https://github.com/acme/api/issues/12');
  });
});
