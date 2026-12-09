import type { DashboardTask } from '@code-zero/api';
import type { CheckResult, Finding, TaskResult, Verdict } from '@code-zero/shared';

const MINUTE = 60_000;

/** An ISO time `minutes` before now, so an age reads the same whenever the test runs. */
export function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * MINUTE).toISOString();
}

function check(exitCode: number): CheckResult {
  return {
    kind: 'test',
    command: 'aube test',
    exitCode,
    stdout: '',
    stderr: '',
    durationMs: 1_000,
  };
}

function finding(id: string, verdict: Verdict): Finding {
  return {
    id,
    verdict,
    rejectionReasons: [],
    title: id,
    explanation: id,
    severity: 'medium',
    confidence: 0.5,
    valid: verdict === 'accepted',
    evidence: [],
    files: [],
    location: null,
  };
}

/** A result with `passed` passing and `failed` failing Checks and one Finding. */
export function resultOf(summary: string, passed: number, failed: number): TaskResult {
  return {
    id: 'cz_run',
    state: 'needs-human',
    verdict: 'accepted',
    verified: true,
    findings: [finding('f1', 'accepted')],
    changeRisk: null,
    plan: [],
    acceptanceCriteria: [],
    checks: [
      ...Array.from({ length: passed }, () => check(0)),
      ...Array.from({ length: failed }, () => check(1)),
    ],
    changedFiles: [],
    attempts: 1,
    events: [],
    usage: {
      modelCalls: 1,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 100,
      latencyMs: 0,
      costUsd: 0,
      models: {},
    },
    runner: { kind: 'local', isolated: false, writable: false, network: 'none' },
    summary,
  };
}

export function pullRequestTask(
  id: string,
  repository: string,
  number: number,
  title: string,
  overrides: Partial<DashboardTask> = {},
): DashboardTask {
  const [owner = '', repo = ''] = repository.split('/');
  return {
    id,
    repository,
    status: 'needs-human',
    createdAt: minutesAgo(60),
    updatedAt: minutesAgo(10),
    events: [],
    mode: 'suggest',
    subject: {
      _tag: 'PullRequest',
      provider: 'github',
      owner,
      repo,
      number,
      details: { title, author: 'octo', url: `https://example.test/pr/${number}` },
    },
    ...overrides,
  };
}

/** A Task stored before plan 2A: no Mode, no subject, no result. */
export function legacyTask(id: string, repository: string): DashboardTask {
  return {
    id,
    repository,
    status: 'completed',
    createdAt: minutesAgo(90),
    updatedAt: minutesAgo(80),
    events: [],
  };
}
