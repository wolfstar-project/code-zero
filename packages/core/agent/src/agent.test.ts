import { defaultConfig, type CodeZeroConfig } from '@code-zero/config';
import type { ModelContext, ModelProvider } from '@code-zero/models';
import type { Runner } from '@code-zero/runner';
import type {
  AgentDecision,
  Finding,
  ModelFinding,
  RunMode,
  RunnerDescription,
  TaskEvent,
  TaskResult,
} from '@code-zero/shared';
import { describe, expect, it } from 'vitest';

import {
  aggregateVerdict,
  CodeZero,
  classifyChangeRisk,
  confidenceRefusal,
  sanitizeAcceptanceCriteria,
} from './agent.js';

const sourceFile = 'export function load() {\n  return null;\n}\n';

function config(overrides: Partial<CodeZeroConfig> = {}): CodeZeroConfig {
  return {
    ...structuredClone(defaultConfig),
    checks: ['pnpm run test'],
    autofix: {
      ...defaultConfig.autofix,
      enabled: true,
      minConfidence: 0.8,
      allowedChangeRisks: ['mechanical', 'behavioral'],
      requireIsolated: false,
    },
    agent: { maxAttempts: 2, timeoutMs: 1_000, maxChangedFiles: 5 },
    ...overrides,
  };
}

function finding(overrides: Partial<ModelFinding> = {}): ModelFinding {
  return {
    title: 'Null return is dereferenced',
    explanation: 'load() returns null but callers dereference it.',
    severity: 'high',
    confidence: 0.95,
    valid: true,
    evidence: ['`return null;` in src/user.ts'],
    files: ['src/user.ts'],
    location: null,
    ...overrides,
  };
}

function decision(overrides: Partial<AgentDecision> = {}): AgentDecision {
  return {
    findings: [finding()],
    changeRisk: 'mechanical',
    plan: ['Guard the null return'],
    changes: [
      {
        path: 'src/user.ts',
        content: 'export function load() {\n  return {};\n}\n',
        reason: 'guard',
      },
    ],
    ...overrides,
  };
}

interface HarnessOptions {
  /** One decision per model call; the last one repeats. */
  decisions?: AgentDecision[];
  /** Exit codes per repair attempt, one entry per check in that attempt. */
  exitCodes?: number[][];
  /** Number of checks a single attempt runs, used to group `exitCodes`. */
  checksPerAttempt?: number;
  overrides?: Partial<CodeZeroConfig>;
  runner?: Partial<RunnerDescription>;
  files?: Record<string, string>;
  reviewFiles?: string[];
  changedFiles?: string[];
  onEvent?: (event: TaskEvent) => void;
  model?: ModelProvider;
}

interface Harness {
  agent: CodeZero;
  writes: { path: string; content: string }[];
  commands: string[];
  modelCalls: ModelContext[];
  contextCalls: Parameters<Runner['context']>[0][];
}

function harness(options: HarnessOptions = {}): Harness {
  const decisions = options.decisions ?? [decision()];
  const files: Record<string, string> = options.files ?? {
    'src/user.ts': sourceFile,
    'package.json': JSON.stringify({ scripts: { test: 'vitest run' } }),
    'pnpm-lock.yaml': '',
  };
  const writes: { path: string; content: string }[] = [];
  const commands: string[] = [];
  const modelCalls: ModelContext[] = [];
  const contextCalls: Parameters<Runner['context']>[0][] = [];
  const checksPerAttempt = options.checksPerAttempt ?? 1;
  let checkCall = 0;

  const model: ModelProvider = options.model ?? {
    decide: async (context) => {
      modelCalls.push(context);
      return decisions[Math.min(modelCalls.length - 1, decisions.length - 1)] ?? decision();
    },
  };

  const description: RunnerDescription = {
    kind: 'local',
    isolated: false,
    writable: true,
    network: 'none',
    ...options.runner,
  };

  const runner: Runner = {
    describe: () => description,
    context: async (contextOptions) => {
      contextCalls.push(contextOptions);
      return 'FILES\nsrc/user.ts\n\nCHANGED FILES\nsrc/user.ts\n\nDIFF\n';
    },
    reviewFiles: async () => options.reviewFiles ?? ['src/user.ts'],
    read: async (path) => {
      const content = files[path];
      if (content === undefined) throw new Error(`missing ${path}`);
      return content;
    },
    readBytes: async (path) => {
      const content = files[path];
      if (content === undefined) throw new Error(`missing ${path}`);
      return new TextEncoder().encode(content);
    },
    resolveBase: async () => ({ _tag: 'Unavailable', reason: 'no checkout in this suite' }),
    readBase: async () => ({ _tag: 'Unavailable', reason: 'not read in this suite' }),
    exists: async (path) => path in files,
    write: async (path, content) => {
      if (!description.writable) throw new Error('read-only runner');
      writes.push({ path, content });
      files[path] = content;
    },
    check: async (command) => {
      commands.push(command);
      const attempt = Math.floor(checkCall / checksPerAttempt);
      const index = checkCall % checksPerAttempt;
      checkCall += 1;
      const exitCode = options.exitCodes?.[attempt]?.[index] ?? 0;
      return {
        kind: null,
        command,
        exitCode,
        stdout: '',
        stderr: exitCode === 0 ? '' : 'assertion failed',
        durationMs: 1,
      };
    },
    changedFiles: async () =>
      options.changedFiles ?? [...new Set(writes.map((write) => write.path))],
  };

  return {
    agent: new CodeZero({
      model,
      runner,
      config: config(options.overrides),
      ...(options.onEvent === undefined ? {} : { onEvent: options.onEvent }),
    }),
    writes,
    commands,
    modelCalls,
    contextCalls,
  };
}

function run(agent: CodeZero, mode: RunMode): Promise<TaskResult> {
  return agent.run({ repository: '/checkout', feedback: 'load() can return null', mode });
}

describe('read-only modes', () => {
  it('never writes in observe mode', async () => {
    const { agent, writes, commands } = harness();
    const result = await run(agent, 'observe');
    expect(result.state).toBe('completed');
    expect(result.verdict).toBe('accepted');
    expect(result.verified).toBe(false);
    expect(writes).toEqual([]);
    expect(commands).toEqual([]);
    expect(result.summary).toContain('without modifying files');
  });

  it('never writes in suggest mode', async () => {
    const { agent, writes } = harness();
    const result = await run(agent, 'suggest');
    expect(result.state).toBe('completed');
    expect(writes).toEqual([]);
  });

  it('aggregates adapter-authored model usage into the task result', async () => {
    const { agent } = harness({
      decisions: [
        decision({
          usage: {
            provider: 'openai-compatible',
            model: 'gpt-5',
            inputTokens: 100,
            outputTokens: 25,
            totalTokens: 125,
            latencyMs: 400,
            costUsd: 0.001,
          },
        }),
      ],
    });
    const result = await run(agent, 'observe');
    expect(result.usage).toEqual({
      modelCalls: 1,
      inputTokens: 100,
      outputTokens: 25,
      totalTokens: 125,
      latencyMs: 400,
      costUsd: 0.001,
      models: { 'gpt-5': 1 },
    });
  });

  it('reports only when repository policy disables autofix', async () => {
    const { agent, writes } = harness({
      overrides: { autofix: { ...defaultConfig.autofix, enabled: false, minConfidence: 0.8 } },
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('completed');
    expect(result.verified).toBe(false);
    expect(writes).toEqual([]);
    expect(result.summary).toContain('policy disables automatic fixes');
  });
});

describe('proactive review', () => {
  it('inspects the pull-request base-to-head diff without requiring reviewer feedback', async () => {
    const { agent, contextCalls, modelCalls, writes } = harness();
    const result = await agent.run({
      repository: '/checkout',
      mode: 'observe',
      trigger: 'proactive',
      pullRequest: {
        owner: 'acme',
        repo: 'app',
        number: 7,
        baseSha: 'b'.repeat(40),
        headSha: 'a'.repeat(40),
      },
    });
    expect(result.state).toBe('completed');
    expect(contextCalls).toEqual([{ baseSha: 'b'.repeat(40), headSha: 'a'.repeat(40) }]);
    expect(modelCalls[0]?.input.trigger).toBe('proactive');
    expect(writes).toEqual([]);
  });

  it('requires feedback for a feedback-triggered run', async () => {
    const { agent } = harness();
    const result = await agent.run({ repository: '/checkout', mode: 'observe' });
    expect(result.state).toBe('failed');
    expect(result.summary).toContain('failed before a verified result');
  });

  it('rejects a proactive finding that is unrelated to the changed files', async () => {
    const { agent, writes } = harness({
      reviewFiles: ['src/changed.ts'],
      files: {
        'src/user.ts': sourceFile,
        'src/changed.ts': 'export const changed = true;\n',
        'package.json': JSON.stringify({ scripts: { test: 'vitest run' } }),
        'pnpm-lock.yaml': '',
      },
    });
    const result = await agent.run({
      repository: '/checkout',
      mode: 'fix',
      trigger: 'proactive',
    });
    expect(result.verdict).toBe('rejected');
    expect(result.findings[0]?.rejectionReasons).toContain(
      'The finding does not cite a file changed by the proactive review diff.',
    );
    expect(writes).toEqual([]);
  });
});

describe('issue tasks', () => {
  it('runs an issue task and records its acceptance criteria as evidence', async () => {
    const { agent, modelCalls } = harness({
      decisions: [
        decision({
          acceptanceCriteria: ['  load() never returns null  ', '', 'callers stay unchanged'],
        }),
      ],
    });
    const result = await agent.run({
      repository: '/checkout',
      feedback: '[issue #12 by dev] Guard the null return',
      mode: 'fix',
      trigger: 'issue',
      issue: { owner: 'acme', repo: 'app', number: 12 },
    });
    expect(result.state).toBe('completed');
    expect(result.verified).toBe(true);
    expect(modelCalls[0]?.input.trigger).toBe('issue');
    expect(result.acceptanceCriteria).toEqual([
      'load() never returns null',
      'callers stay unchanged',
    ]);
  });

  it('requires an isolated runner for issue-triggered fixes when configured', async () => {
    const { agent, writes } = harness({
      overrides: {
        autofix: {
          ...defaultConfig.autofix,
          enabled: true,
          allowedChangeRisks: ['mechanical', 'behavioral'],
          requireIsolated: true,
        },
      },
    });
    const result = await agent.run({
      repository: '/checkout',
      feedback: '[issue #12 by dev] Guard the null return',
      mode: 'fix',
      trigger: 'issue',
      issue: { owner: 'acme', repo: 'app', number: 12 },
    });
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('isolated runner');
    expect(writes).toEqual([]);
  });

  it('bounds model-authored acceptance criteria before they become evidence', () => {
    const oversized = Array.from({ length: 30 }, (_unused, index) => `criterion ${String(index)}`);
    expect(sanitizeAcceptanceCriteria(oversized)).toHaveLength(20);
    expect(sanitizeAcceptanceCriteria(undefined)).toEqual([]);
    const [long] = sanitizeAcceptanceCriteria(['x'.repeat(1_000)]);
    expect(long?.length).toBeLessThan(600);
  });
});

describe('rejecting unsupported feedback', () => {
  it('completes with a rejected verdict and keeps the reasons', async () => {
    const { agent, writes } = harness({
      decisions: [decision({ findings: [finding({ valid: false })] })],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('completed');
    expect(result.verdict).toBe('rejected');
    expect(result.verified).toBe(false);
    expect(result.findings[0]?.rejectionReasons.length).toBeGreaterThan(0);
    expect(writes).toEqual([]);
  });

  it('rejects a claim about a file that is not in the checkout', async () => {
    const { agent } = harness({
      decisions: [decision({ findings: [finding({ files: ['src/ghost.ts'] })] })],
    });
    const result = await run(agent, 'fix');
    expect(result.verdict).toBe('rejected');
    expect(result.findings[0]?.rejectionReasons[0]).toContain('None of the cited files exist');
  });

  it('asks for a human when the claim is supported but low confidence', async () => {
    const { agent, writes } = harness({
      decisions: [decision({ findings: [finding({ confidence: 0.4 })] })],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.verdict).toBe('inconclusive');
    expect(result.summary).toContain('inconclusive');
    expect(writes).toEqual([]);
  });
});

describe('every Finding the review produced', () => {
  const supported = (path: string): ModelFinding =>
    finding({ title: `Supported in ${path}`, files: [path] });
  const invented = (path: string): ModelFinding =>
    finding({ title: `Invented in ${path}`, files: [path], evidence: ['it is broken'] });

  it('keeps every Finding with its own verdict', async () => {
    const { agent } = harness({
      decisions: [decision({ findings: [supported('src/user.ts'), invented('src/ghost.ts')] })],
    });
    const result = await run(agent, 'observe');
    expect(result.findings.map((f) => f.verdict)).toEqual(['accepted', 'rejected']);
    expect(result.findings.map((f) => f.id)).toEqual([
      `${result.id}_finding_1`,
      `${result.id}_finding_2`,
    ]);
    expect(result.verdict).toBe('accepted');
    expect(result.changeRisk).toBe('behavioral');
  });

  it('scopes the fix to the files of accepted Findings only', async () => {
    const { agent, writes } = harness({
      decisions: [
        decision({
          findings: [supported('src/user.ts'), invented('src/ghost.ts')],
          changes: [
            { path: 'src/user.ts', content: 'export const load = () => ({});\n', reason: 'fix' },
            { path: 'src/ghost.ts', content: 'export const ghost = 1;\n', reason: 'drive-by' },
          ],
        }),
      ],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('Change to src/ghost.ts is outside the validated scope');
    expect(writes).toEqual([]);
  });

  it('needs a human when no Finding is accepted and one is inconclusive', async () => {
    const { agent, writes } = harness({
      decisions: [
        decision({
          findings: [invented('src/ghost.ts'), finding({ title: 'Unsure', confidence: 0.4 })],
        }),
      ],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.verdict).toBe('inconclusive');
    expect(result.findings.map((f) => f.verdict)).toEqual(['rejected', 'inconclusive']);
    expect(result.summary).toContain('below the 0.60 required');
    expect(writes).toEqual([]);
  });

  it('stops before any write when an accepted Finding sits beside an inconclusive one', async () => {
    const { agent, writes, commands } = harness({
      decisions: [
        decision({
          findings: [finding(), finding({ title: 'Unsure', confidence: 0.4 })],
          plan: ['Guard the null return'],
          acceptanceCriteria: ['load() never returns null'],
        }),
      ],
    });
    const result = await run(agent, 'fix');
    expect(writes).toEqual([]);
    expect(commands).toEqual([]);
    expect(result.state).toBe('needs-human');
    expect(result.verdict).toBe('inconclusive');
    expect(result.verified).toBe(false);
    expect(result.changedFiles).toEqual([]);
    expect(result.findings.map((f) => [f.verdict, f.files])).toEqual([
      ['accepted', ['src/user.ts']],
      ['inconclusive', ['src/user.ts']],
    ]);
    expect(result.changeRisk).toBe('behavioral');
    expect(result.plan).toEqual(['Guard the null return']);
    expect(result.acceptanceCriteria).toEqual(['load() never returns null']);
    expect(result.summary).toContain('below the 0.60 required');
    expect(result.summary).toContain('The proposed fix would change src/user.ts.');
  });

  it('records why the proposed fix could not apply when a Finding is inconclusive', async () => {
    const { agent, writes } = harness({
      decisions: [
        decision({
          findings: [finding(), finding({ title: 'Unsure', confidence: 0.4 })],
          changes: [{ path: 'src/ghost.ts', content: 'export {};\n', reason: 'drive-by' }],
        }),
      ],
    });
    const result = await run(agent, 'fix');
    expect(writes).toEqual([]);
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('Change to src/ghost.ts is outside the validated scope');
  });

  it('never writes in observe mode when a Finding is inconclusive', async () => {
    const { agent, writes, commands } = harness({
      decisions: [
        decision({ findings: [finding(), finding({ title: 'Unsure', confidence: 0.4 })] }),
      ],
    });
    const result = await run(agent, 'observe');
    expect(writes).toEqual([]);
    expect(commands).toEqual([]);
    expect(result.state).toBe('needs-human');
  });

  it('stores a location path the way the repository spells it', async () => {
    const { agent } = harness({
      decisions: [
        decision({
          findings: [
            finding({ location: { path: './src/user.ts', startLine: 2, endLine: 2 } }),
            finding({ location: { path: 'src\\user.ts', startLine: 1, endLine: 1 } }),
            finding({ location: { path: '././src/user.ts', startLine: 3, endLine: 3 } }),
          ],
        }),
      ],
    });
    const result = await run(agent, 'observe');
    expect(result.findings.map((f) => [f.verdict, f.location?.path])).toEqual([
      ['accepted', 'src/user.ts'],
      ['accepted', 'src/user.ts'],
      ['accepted', 'src/user.ts'],
    ]);
  });

  it('completes with evidence when every Finding is rejected', async () => {
    const { agent, writes } = harness({
      decisions: [decision({ findings: [invented('src/ghost.ts'), invented('src/phantom.ts')] })],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('completed');
    expect(result.verdict).toBe('rejected');
    expect(result.findings.every((f) => f.rejectionReasons.length > 0)).toBe(true);
    expect(result.summary).toContain('Rejected the feedback with evidence');
    expect(writes).toEqual([]);
  });

  it('ignores the Findings of a repair decision', async () => {
    const { agent } = harness({
      exitCodes: [[1], [0]],
      decisions: [decision(), decision({ findings: [invented('src/ghost.ts')] })],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('completed');
    expect(result.verified).toBe(true);
    expect(result.findings.map((f) => [f.title, f.verdict])).toEqual([
      ['Null return is dereferenced', 'accepted'],
    ]);
  });

  it('holds the autofix threshold against the least confident accepted Finding', async () => {
    const { agent, writes } = harness({
      decisions: [
        decision({
          findings: [finding({ confidence: 0.95 }), finding({ title: 'Less', confidence: 0.85 })],
        }),
      ],
      overrides: { autofix: { ...defaultConfig.autofix, enabled: true, minConfidence: 0.9 } },
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('Confidence 0.85 is below the 0.90 required');
    expect(writes).toEqual([]);
  });

  it('needs a human when a provider reports no Finding at all', async () => {
    const { agent, writes } = harness({ decisions: [decision({ findings: [] })] });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.verdict).toBe('inconclusive');
    expect(result.summary).toContain('The review produced no finding.');
    expect(writes).toEqual([]);
  });

  it('refuses to change files when no Finding was accepted, whatever the threshold', () => {
    expect(confidenceRefusal([], 0)).toBe('No finding was accepted, so no file may change.');
  });

  it('keeps the confidence gate for accepted Findings', () => {
    const accepted: Finding = {
      ...finding({ confidence: 0.7 }),
      id: 'a',
      verdict: 'accepted',
      rejectionReasons: [],
    };
    expect(confidenceRefusal([accepted], 0.9)).toBe(
      'Confidence 0.70 is below the 0.90 required to change files.',
    );
    expect(confidenceRefusal([accepted], 0.5)).toBeUndefined();
  });

  it('drops the location of a rejected Finding and keeps a verified one', async () => {
    const { agent } = harness({
      decisions: [
        decision({
          findings: [
            finding({ location: { path: 'src/user.ts', startLine: 2, endLine: 2 } }),
            finding({
              title: 'Past the end',
              location: { path: 'src/user.ts', startLine: 3, endLine: 9 },
            }),
            finding({ valid: false, location: { path: 'src/user.ts', startLine: 1, endLine: 1 } }),
          ],
        }),
      ],
    });
    const result = await run(agent, 'observe');
    expect(result.findings.map((f) => [f.verdict, f.location])).toEqual([
      ['accepted', { path: 'src/user.ts', startLine: 2, endLine: 2 }],
      ['rejected', null],
      ['rejected', null],
    ]);
  });

  it('aggregates verdicts', () => {
    expect(aggregateVerdict(['rejected', 'accepted'])).toBe('accepted');
    expect(aggregateVerdict(['accepted', 'inconclusive'])).toBe('inconclusive');
    expect(aggregateVerdict(['rejected', 'inconclusive'])).toBe('inconclusive');
    expect(aggregateVerdict(['rejected'])).toBe('rejected');
    expect(aggregateVerdict([])).toBe('inconclusive');
  });
});

describe('authorization refusals', () => {
  it('stops when confidence is below the autofix threshold', async () => {
    const { agent, writes } = harness({
      decisions: [decision({ findings: [finding({ confidence: 0.7 })] })],
      overrides: { autofix: { ...defaultConfig.autofix, enabled: true, minConfidence: 0.9 } },
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('below the 0.90 required');
    expect(writes).toEqual([]);
  });

  it('stops when the execution boundary is read-only', async () => {
    const { agent, writes } = harness({ runner: { writable: false } });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('read-only');
    expect(writes).toEqual([]);
  });

  it('always sends a high-impact proposed change for human approval', async () => {
    const { agent, writes } = harness({
      decisions: [decision({ changeRisk: 'high-impact' })],
      overrides: {
        autofix: {
          ...defaultConfig.autofix,
          enabled: true,
          allowedChangeRisks: ['mechanical', 'behavioral'],
          requireIsolated: false,
        },
      },
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('high-impact');
    expect(writes).toEqual([]);
  });

  it('requires approval when repository policy excludes behavioral autofixes', async () => {
    const { agent, writes } = harness({
      decisions: [decision({ changeRisk: 'behavioral' })],
      overrides: {
        autofix: {
          ...defaultConfig.autofix,
          enabled: true,
          allowedChangeRisks: ['mechanical'],
          requireIsolated: false,
        },
      },
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('does not allow behavioral');
    expect(writes).toEqual([]);
  });

  it('requires an isolated runner for autonomous fixes when configured', async () => {
    const { agent, writes } = harness({
      overrides: {
        autofix: {
          ...defaultConfig.autofix,
          enabled: true,
          allowedChangeRisks: ['mechanical', 'behavioral'],
          requireIsolated: true,
        },
      },
    });
    const result = await run(agent, 'autonomous');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('isolated runner');
    expect(writes).toEqual([]);
  });

  it('refuses to change files it cannot verify', async () => {
    const { agent, writes } = harness({
      overrides: { checks: [] },
      files: { 'src/user.ts': sourceFile },
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('No repository-native checks were found');
    expect(writes).toEqual([]);
  });
});

describe('runtime change-risk classification', () => {
  it('raises executable source changes to behavioral', () => {
    expect(
      classifyChangeRisk('mechanical', [
        { path: 'src/user.ts', content: 'export const user = {};\n', reason: 'fix' },
      ]),
    ).toBe('behavioral');
  });

  it('raises verification and dependency changes to high-impact', () => {
    for (const path of ['src/user.test.ts', 'package.json', '.github/workflows/ci.yaml'])
      expect(classifyChangeRisk('mechanical', [{ path, content: '', reason: 'change' }])).toBe(
        'high-impact',
      );
  });

  it('never lowers a conservative model classification', () => {
    expect(
      classifyChangeRisk('high-impact', [
        { path: 'README.md', content: '# Docs\n', reason: 'docs' },
      ]),
    ).toBe('high-impact');
  });
});

describe('narrow scope', () => {
  it('refuses a change outside the validated scope', async () => {
    const { agent, writes } = harness({
      decisions: [
        decision({
          changes: [
            { path: 'src/unrelated.ts', content: 'export const x = 1;\n', reason: 'drive-by' },
          ],
        }),
      ],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('outside the validated scope');
    expect(writes).toEqual([]);
  });

  it('refuses a proactive change to a review file the finding does not cite', async () => {
    const { agent, writes } = harness({
      reviewFiles: ['src/user.ts', 'src/other.ts'],
      files: {
        'src/user.ts': sourceFile,
        'src/other.ts': 'export const other = true;\n',
        'package.json': JSON.stringify({ scripts: { test: 'vitest run' } }),
        'pnpm-lock.yaml': '',
      },
      decisions: [
        decision({
          changes: [
            { path: 'src/other.ts', content: 'export const other = false;\n', reason: 'drive-by' },
          ],
        }),
      ],
    });
    const result = await agent.run({ repository: '/checkout', mode: 'fix', trigger: 'proactive' });
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('outside the validated scope');
    expect(writes).toEqual([]);
  });

  it('refuses a change that tries to leave the checkout', async () => {
    const { agent, writes } = harness({
      decisions: [
        decision({ changes: [{ path: '../../etc/passwd', content: 'root', reason: 'escape' }] }),
      ],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('not inside the checkout');
    expect(writes).toEqual([]);
  });

  it('refuses a change set wider than the narrow-fix budget', async () => {
    const changes = Array.from({ length: 6 }, (_unused, index) => ({
      path: `src/file${String(index)}.ts`,
      content: 'export const x = 1;\n',
      reason: 'wide',
    }));
    const { agent, writes } = harness({ decisions: [decision({ changes })] });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('above the 5 allowed');
    expect(writes).toEqual([]);
  });

  it('refuses to claim a fix when the plan proposes no change', async () => {
    const { agent } = harness({ decisions: [decision({ changes: [] })] });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.summary).toContain('nothing to verify');
  });

  it('normalizes a scoped path the model wrote differently', async () => {
    const { agent, writes } = harness({
      decisions: [
        decision({
          changes: [
            {
              path: './src/user.ts',
              content: 'export const load = () => ({});\n',
              reason: 'guard',
            },
          ],
        }),
      ],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('completed');
    expect(writes[0]?.path).toBe('src/user.ts');
  });
});

describe('verification', () => {
  it('writes, verifies, and reports proof when checks pass', async () => {
    const { agent, writes, commands } = harness();
    const result = await run(agent, 'fix');
    expect(result.state).toBe('completed');
    expect(result.verified).toBe(true);
    expect(result.verdict).toBe('accepted');
    expect(writes).toHaveLength(1);
    expect(commands).toEqual(['pnpm run test']);
    expect(result.changedFiles).toEqual(['src/user.ts']);
    expect(result.attempts).toBe(1);
  });

  it('discovers the checkout native checks when none are configured', async () => {
    const { agent, commands } = harness({ overrides: { checks: [] } });
    const result = await run(agent, 'fix');
    expect(commands).toEqual(['pnpm run test']);
    expect(result.verified).toBe(true);
  });

  it('records the kind of each Check it ran', async () => {
    const { agent } = harness({
      overrides: { checks: [] },
      checksPerAttempt: 2,
      files: {
        'src/user.ts': sourceFile,
        'package.json': JSON.stringify({ scripts: { lint: 'oxlint', test: 'vitest run' } }),
        'pnpm-lock.yaml': '',
      },
    });
    const result = await run(agent, 'fix');
    expect(result.checks.map((check) => check.kind)).toEqual(['lint', 'test']);
  });

  it('repairs once and then verifies', async () => {
    const { agent, modelCalls, commands } = harness({ exitCodes: [[1], [0]] });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('completed');
    expect(result.verified).toBe(true);
    expect(result.attempts).toBe(2);
    expect(commands).toHaveLength(2);
    expect(modelCalls[1]?.previousFailure).toContain('assertion failed');
  });

  it('stops at the repair budget and never reports failure as success', async () => {
    const { agent, commands } = harness({ exitCodes: [[1], [1]] });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.verified).toBe(false);
    expect(result.attempts).toBe(2);
    expect(commands).toHaveLength(2);
    expect(result.events.filter((event) => event.state === 'executing')).toHaveLength(2);
    expect(result.summary).toContain('still fails after 2 attempt(s)');
  });

  it('is unverified when any single check in an attempt fails', async () => {
    const { agent } = harness({
      overrides: { checks: ['pnpm run lint', 'pnpm run test'] },
      checksPerAttempt: 2,
      exitCodes: [
        [0, 1],
        [0, 1],
      ],
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.verified).toBe(false);
    expect(result.checks.map((check) => check.exitCode)).toEqual([0, 1]);
  });

  it('refuses to call a passing run verified when nothing actually changed', async () => {
    const { agent } = harness({ changedFiles: [] });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('needs-human');
    expect(result.verified).toBe(false);
    expect(result.summary).toContain('checkout is unchanged');
  });
});

describe('terminal states', () => {
  it('fails deterministically when a dependency throws', async () => {
    const { agent } = harness({
      model: {
        decide: async () => {
          throw new Error('provider unavailable');
        },
      },
    });
    const result = await run(agent, 'observe');
    expect(result.state).toBe('failed');
    expect(result.verified).toBe(false);
    expect(result.findings).toEqual([]);
    expect(result.changeRisk).toBeNull();
    expect(result.events.at(-1)).toMatchObject({
      state: 'failed',
      message: 'provider unavailable',
    });
  });

  it('records the boundary that produced the result', async () => {
    const { agent } = harness({ runner: { kind: 'container', isolated: true } });
    const result = await run(agent, 'fix');
    expect(result.runner).toMatchObject({ kind: 'container', isolated: true });
  });

  it('walks the documented lifecycle in order', async () => {
    const { agent } = harness();
    const result = await run(agent, 'fix');
    expect(result.events.map((event) => event.state)).toEqual([
      'discovering',
      'understanding',
      'validating',
      'planning',
      'executing',
      'verifying',
      'reviewing',
    ]);
  });

  it('records the repair edge back to planning', async () => {
    const { agent } = harness({ exitCodes: [[1], [0]] });
    const result = await run(agent, 'fix');
    expect(result.events.map((event) => event.state)).toEqual([
      'discovering',
      'understanding',
      'validating',
      'planning',
      'executing',
      'verifying',
      'planning',
      'executing',
      'verifying',
      'reviewing',
    ]);
  });

  it('cannot be diverted by an observer that throws', async () => {
    const seen: string[] = [];
    const { agent } = harness({
      onEvent: (event) => {
        seen.push(event.state);
        throw new Error('observer exploded');
      },
    });
    const result = await run(agent, 'fix');
    expect(result.state).toBe('completed');
    expect(result.verified).toBe(true);
    expect(seen.length).toBeGreaterThan(0);
  });

  it('always reports the source alongside the outcome', async () => {
    const { agent } = harness();
    const result = await agent.run({
      repository: '/checkout',
      feedback: 'load() can return null',
      mode: 'observe',
      source: 'github:acme/app#7',
    });
    expect(result.summary).toContain('(github:acme/app#7)');
  });
});
