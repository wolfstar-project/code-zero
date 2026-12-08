import {
  knownLockfiles,
  mayAutofixChange,
  mayModifyRepository,
  resolveChecks,
  type CodeZeroConfig,
  type PlannedCheck,
  type RepositoryProbe,
} from '@code-zero/config';
import type { ModelProvider } from '@code-zero/models';
import type { Runner } from '@code-zero/runner';
import {
  allChecksPassed,
  checkOutcome,
  emptyTaskUsage,
  isRepositoryRelativePath,
  now,
  findingForVerdict,
  primaryFinding,
  taskId,
  truncateHead,
  truncateTail,
  type CheckResult,
  type ChangeRisk,
  type Finding,
  type ModelFinding,
  type ModelCallUsage,
  type ProposedChange,
  type ReviewInput,
  type TaskEvent,
  type TaskResult,
  type TaskState,
  type TaskUsage,
  type TerminalState,
  type Verdict,
} from '@code-zero/shared';

import { LifecycleMachine } from './state.js';
import { validateFinding, type ValidationOutcome } from './validation.js';

export interface AgentDependencies {
  model: ModelProvider;
  runner: Runner;
  config: CodeZeroConfig;
  onEvent?: (event: TaskEvent) => void;
  /** Control-plane supplied identifier used to correlate queued and running records. */
  taskIdentifier?: string;
}

/** How much failing output is fed back into the next repair attempt. */
const MAX_FAILURE_CONTEXT = 8_000;

/**
 * The find, fix, and verify loop.
 *
 * A run walks `discover -> understand -> validate -> plan -> execute -> verify -> review`, repairing
 * from `verify` back to `plan` until the repair budget is spent. Reviewer feedback is never trusted
 * on arrival: it is validated against the checkout first, and a claim that is not supported is
 * rejected with its reasons kept as evidence. Changes are applied only through the runner boundary,
 * only inside the validated scope, and only when both the run mode and repository policy allow it.
 */
export class CodeZero {
  constructor(private readonly dependencies: AgentDependencies) {}

  async run(input: ReviewInput): Promise<TaskResult> {
    const run = new Run(this.dependencies, input);
    try {
      return await this.execute(run, input);
    } catch (error) {
      run.emit('failed', error instanceof Error ? error.message : String(error));
      return run.finish('failed', 'The run failed before a verified result was produced.');
    }
  }

  private async execute(run: Run, input: ReviewInput): Promise<TaskResult> {
    const { config, model, runner } = this.dependencies;

    if (
      input.trigger !== 'proactive' &&
      !input.items?.length &&
      (input.feedback === undefined || input.feedback.trim().length === 0)
    )
      throw new Error('Feedback is required unless the review trigger is proactive');

    run.emit('discovering', 'Collecting the checkout, its diff, and its native checks');
    const probe = await this.probeRepository();
    const checks = resolveChecks(config.checks, probe);
    const contextOptions = input.pullRequest
      ? { baseSha: input.pullRequest.baseSha, headSha: input.pullRequest.headSha }
      : undefined;
    const reviewFiles =
      input.trigger === 'proactive' ? await runner.reviewFiles(contextOptions) : [];
    const effectiveInput: ReviewInput =
      input.trigger === 'proactive' ? { ...input, files: reviewFiles } : input;
    const repositoryContext = await runner.context(contextOptions);

    run.emit(
      'understanding',
      `Interpreting ${describeFeedback(effectiveInput)} against the checkout`,
    );
    let decision = await model.decide({ input: effectiveInput, repositoryContext });
    run.recordUsage(decision.usage);

    run.emit('validating', 'Testing each finding against repository evidence');
    const validationScope = input.trigger === 'proactive' ? { requiredFiles: reviewFiles } : {};
    const validated: ValidatedFinding[] = [];
    for (const reported of decision.findings)
      validated.push({
        reported,
        outcome: await validateFinding(reported, config.validation, runner, validationScope),
      });
    let changeRisk = classifyChangeRisk(decision.changeRisk, decision.changes);
    run.changeRisk = changeRisk;
    const findings = run.recordFindings(validated);

    const primary = primaryFinding(findings);
    if (primary === null) return run.finish('needs-human', 'The review produced no finding.');
    const verdict = aggregateVerdict(findings.map((finding) => finding.verdict));
    const deciding = findingForVerdict(findings, verdict) ?? primary;
    if (verdict === 'rejected')
      return run.finish(
        'completed',
        `Rejected the feedback with evidence: ${deciding.rejectionReasons.join(' ')}`,
      );
    // The first validation stands: a repair decision never widens or replaces this set.
    const accepted = findings.filter((finding) => finding.verdict === 'accepted');
    const scope = accepted.flatMap((finding) => finding.files);

    if (verdict === 'inconclusive') {
      // A Member decides before any file changes. The proposed fix stays on record as evidence.
      run.plan = [...decision.plan];
      run.acceptanceCriteria = sanitizeAcceptanceCriteria(decision.acceptanceCriteria);
      const proposed =
        accepted.length === 0 ? '' : ` ${describeProposedFix(decision.changes, scope, config)}`;
      return run.finish(
        'needs-human',
        `Evidence is inconclusive. ${deciding.rejectionReasons.join(' ')}${proposed}`,
      );
    }

    run.emit('planning', 'Recording an evidence-backed plan', 1);
    run.plan = [...decision.plan];
    run.acceptanceCriteria = sanitizeAcceptanceCriteria(decision.acceptanceCriteria);

    const refusal = this.authorize(input, primary, accepted, changeRisk, checks);
    if (refusal) return run.finish(refusal.state, refusal.summary);

    let previousFailure: string | undefined;
    for (let attempt = 1; attempt <= config.agent.maxAttempts; attempt++) {
      run.attempts = attempt;
      if (attempt > 1) {
        run.emit('planning', 'Replanning after failed verification', attempt);
        decision = await model.decide({
          input: effectiveInput,
          repositoryContext,
          ...(previousFailure === undefined ? {} : { previousFailure }),
        });
        run.recordUsage(decision.usage);
        changeRisk = classifyChangeRisk(decision.changeRisk, decision.changes);
        run.changeRisk = changeRisk;
        run.plan = [...decision.plan];
        run.acceptanceCriteria = sanitizeAcceptanceCriteria(decision.acceptanceCriteria);
        const repairRefusal = this.authorize(input, primary, accepted, changeRisk, checks);
        if (repairRefusal) return run.finish(repairRefusal.state, repairRefusal.summary);
      }

      const scoped = scopeChanges(decision.changes, scope, config.agent.maxChangedFiles);
      if ('reason' in scoped) return run.finish('needs-human', scoped.reason);

      run.emit('executing', `Applying ${String(scoped.changes.length)} planned change(s)`, attempt);
      for (const change of scoped.changes) await runner.write(change.path, change.content);

      run.emit('verifying', `Running ${String(checks.length)} repository check(s)`, attempt);
      run.checks = [];
      for (const planned of checks)
        run.checks.push({
          ...(await runner.check(planned.command, config.agent.timeoutMs)),
          kind: planned.kind,
        });

      const failures = run.checks.filter((check) => checkOutcome(check) === 'fail');
      if (failures.length === 0) {
        run.emit('reviewing', 'Inspecting the resulting diff');
        run.changedFiles = await runner.changedFiles();
        if (run.changedFiles.length === 0)
          return run.finish(
            'needs-human',
            'Every check passed but the checkout is unchanged, so nothing was actually fixed.',
          );
        return run.finish('completed', `Fixed and verified: ${primary.title}`);
      }
      previousFailure = summarizeFailures(failures);
    }

    run.changedFiles = await runner.changedFiles();
    return run.finish(
      'needs-human',
      `Verification still fails after ${String(config.agent.maxAttempts)} attempt(s); the changes were left in place for review.`,
    );
  }

  /**
   * Decide whether this run may modify the checkout.
   *
   * Each refusal is a distinct, reportable outcome rather than a silent downgrade, so the evidence
   * always says why nothing was written.
   */
  private authorize(
    input: ReviewInput,
    primary: Finding,
    accepted: readonly Finding[],
    changeRisk: ChangeRisk,
    checks: readonly PlannedCheck[],
  ): { state: TerminalState; summary: string } | undefined {
    const { config, runner } = this.dependencies;
    if (!mayModifyRepository(config, input.mode))
      return {
        state: 'completed',
        summary:
          input.mode === 'observe' || input.mode === 'suggest'
            ? `Validated and reported without modifying files: ${primary.title}`
            : `Repository policy disables automatic fixes, so ${primary.title} was reported only.`,
      };
    const lowConfidence = confidenceRefusal(accepted, config.autofix.minConfidence);
    if (lowConfidence !== undefined) return { state: 'needs-human', summary: lowConfidence };
    if (changeRisk === 'high-impact')
      return {
        state: 'needs-human',
        summary: 'The proposed fix is high-impact and always requires human approval.',
      };
    if (!mayAutofixChange(config, changeRisk))
      return {
        state: 'needs-human',
        summary: `Repository policy does not allow ${changeRisk} changes to be fixed automatically.`,
      };
    if (!runner.describe().writable)
      return {
        state: 'needs-human',
        summary: 'The execution boundary is read-only, so no change could be applied.',
      };
    if (
      (input.mode === 'autonomous' || input.trigger === 'proactive' || input.trigger === 'issue') &&
      config.autofix.requireIsolated &&
      !runner.describe().isolated
    )
      return {
        state: 'needs-human',
        summary:
          'Repository policy requires an isolated runner for proactive, issue, or autonomous fixes.',
      };
    if (checks.length === 0)
      return {
        state: 'needs-human',
        summary:
          'No repository-native checks were found, so a change could not be verified. Configure `checks` in .code-zero.yml.',
      };
    return undefined;
  }

  /** Read what the checkout says about its own tooling, through the runner boundary. */
  private async probeRepository(): Promise<RepositoryProbe> {
    const { runner } = this.dependencies;
    let packageJson: string | null = null;
    try {
      packageJson = await runner.read('package.json');
    } catch {
      packageJson = null;
    }
    const lockfiles: string[] = [];
    for (const lockfile of knownLockfiles)
      if (await runner.exists(lockfile)) lockfiles.push(lockfile);
    return { packageJson, lockfiles };
  }
}

/** One model-reported Finding and what the validation policy decided about it. */
interface ValidatedFinding {
  reported: ModelFinding;
  outcome: ValidationOutcome;
}

/** Mutable bookkeeping for one run, kept separate from the decisions the agent makes. */
class Run {
  readonly id: string;
  readonly events: TaskEvent[] = [];
  private readonly machine = new LifecycleMachine();
  plan: string[] = [];
  acceptanceCriteria: string[] = [];
  checks: CheckResult[] = [];
  changedFiles: string[] = [];
  attempts = 0;
  changeRisk: ChangeRisk | null = null;
  private findings: Finding[] = [];
  private readonly usage: TaskUsage = emptyTaskUsage();

  constructor(
    private readonly dependencies: AgentDependencies,
    private readonly input: ReviewInput,
  ) {
    this.id = dependencies.taskIdentifier ?? taskId();
  }

  emit(state: TaskState, message: string, attempt?: number): void {
    this.machine.to(state);
    const event: TaskEvent = {
      state,
      message,
      timestamp: now(),
      ...(attempt === undefined ? {} : { attempt }),
    };
    this.events.push(event);
    try {
      this.dependencies.onEvent?.(event);
    } catch {
      // Observation must never change the outcome of a run.
    }
  }

  /** Record each validated Finding, numbered from 1 in the order the model reported them. */
  recordFindings(validated: readonly ValidatedFinding[]): Finding[] {
    this.findings = validated.map(({ reported, outcome }, index) => ({
      ...reported,
      // The policy rejected this Finding, so its location is model output nobody verified. A
      // verified one is stored the way the repository spells the path, so it matches the diff.
      location:
        outcome.verdict === 'rejected' || reported.location === null
          ? null
          : { ...reported.location, path: normalizePath(reported.location.path) },
      id: `${this.id}_finding_${String(index + 1)}`,
      verdict: outcome.verdict,
      rejectionReasons: [...outcome.reasons],
    }));
    return [...this.findings];
  }

  recordUsage(usage: ModelCallUsage | undefined): void {
    if (!usage) return;
    this.usage.modelCalls += 1;
    this.usage.inputTokens += usage.inputTokens;
    this.usage.outputTokens += usage.outputTokens;
    this.usage.totalTokens += usage.totalTokens;
    this.usage.latencyMs += usage.latencyMs;
    this.usage.costUsd += usage.costUsd;
    this.usage.models[usage.model] = (this.usage.models[usage.model] ?? 0) + 1;
  }

  /**
   * Produce the terminal result.
   *
   * `verified` is derived here and nowhere else: a run is verified only when it completed, applied a
   * change, and every executed check passed. No branch above can assert verification it did not
   * earn.
   */
  finish(state: TerminalState, summary: string): TaskResult {
    const settled = this.machine.finish(state);
    const verified =
      settled === 'completed' && this.changedFiles.length > 0 && allChecksPassed(this.checks);
    return {
      id: this.id,
      state: settled,
      verdict: aggregateVerdict(this.findings.map((finding) => finding.verdict)),
      verified,
      findings: [...this.findings],
      changeRisk: this.changeRisk,
      plan: [...this.plan],
      acceptanceCriteria: [...this.acceptanceCriteria],
      checks: [...this.checks],
      changedFiles: [...this.changedFiles],
      attempts: this.attempts,
      events: [...this.events],
      usage: { ...this.usage, models: { ...this.usage.models } },
      runner: this.dependencies.runner.describe(),
      summary: this.input.source ? `${summary} (${this.input.source})` : summary,
    };
  }
}

/**
 * Why the accepted Findings may not change files on confidence grounds, or undefined when they may.
 *
 * Every accepted Finding widens the writable scope, so the least confident one sets the bar. With
 * no accepted Finding there is nothing to trust, so the gate fails closed whatever the threshold.
 */
export function confidenceRefusal(
  accepted: readonly Finding[],
  minConfidence: number,
): string | undefined {
  if (accepted.length === 0) return 'No finding was accepted, so no file may change.';
  const confidence = Math.min(...accepted.map((finding) => finding.confidence));
  return confidence < minConfidence
    ? `Confidence ${confidence.toFixed(2)} is below the ${minConfidence.toFixed(2)} required to change files.`
    : undefined;
}

/**
 * The verdict of a whole review, from the verdicts of its Findings.
 *
 * A single inconclusive Finding needs a human, even beside an accepted one: the Task stops before
 * any file changes, so a Member decides. Without an inconclusive Finding, one accepted Finding is
 * enough to act on, and only a review whose every Finding was rejected is rejected. A review with
 * no Finding proves nothing, so it is inconclusive.
 */
export function aggregateVerdict(verdicts: readonly Verdict[]): Verdict {
  if (verdicts.length === 0 || verdicts.includes('inconclusive')) return 'inconclusive';
  if (verdicts.includes('accepted')) return 'accepted';
  return 'rejected';
}

/**
 * Which files the proposed fix would change, or why it could not apply as proposed.
 *
 * Only for the record: nothing is written. The paths pass the same scope gate as a fix that runs.
 */
function describeProposedFix(
  changes: readonly ProposedChange[],
  scope: readonly string[],
  config: CodeZeroConfig,
): string {
  const scoped = scopeChanges(changes, scope, config.agent.maxChangedFiles);
  if ('reason' in scoped) return `The proposed fix cannot apply as it is: ${scoped.reason}`;
  return `The proposed fix would change ${scoped.changes.map((change) => change.path).join(', ')}.`;
}

/**
 * Restrict a change set to the scope the validated Findings established.
 *
 * A fix is only narrow if it touches the files the evidence pointed at, so only the files the
 * accepted Findings cite are writable. Merely appearing in the review diff is not enough: the
 * validation accepted claims about the cited files, not about every file the diff happens to
 * touch, and a file cited only by a rejected Finding was never accepted at all. Anything else,
 * including a plausible-looking refactor of an unrelated file, is refused and handed to a human.
 */
export function scopeChanges(
  changes: readonly ProposedChange[],
  scope: readonly string[],
  maxChangedFiles: number,
): { changes: ProposedChange[] } | { reason: string } {
  if (changes.length === 0)
    return { reason: 'The plan produced no file changes, so there is nothing to verify.' };
  if (changes.length > maxChangedFiles)
    return {
      reason: `The plan changes ${String(changes.length)} files, above the ${String(maxChangedFiles)} allowed for a narrow fix.`,
    };

  const writable = new Set(
    scope.filter((path) => isRepositoryRelativePath(path)).map(normalizePath),
  );
  const accepted: ProposedChange[] = [];
  for (const change of changes) {
    if (!isRepositoryRelativePath(change.path))
      return { reason: `Change path is not inside the checkout: ${change.path}` };
    const path = normalizePath(change.path);
    if (!writable.has(path))
      return {
        reason: `Change to ${change.path} is outside the validated scope (${[...writable].join(', ')}).`,
      };
    accepted.push({ ...change, path });
  }
  return { changes: accepted };
}

const HIGH_IMPACT_PATHS = [
  /(^|\/)\.code-zero\.ya?ml$/u,
  /(^|\/)\.github\//u,
  /(^|\/)(?:migrations?|schema)\//u,
  /(^|\/)(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/u,
  /(^|\/)(?:tests?|__tests__)\//u,
  /(?:^|\.)test\.[^/]+$/u,
  /(?:^|\.)spec\.[^/]+$/u,
] as const;
const EXECUTABLE_SOURCE =
  /\.(?:[cm]?[jt]sx?|py|rb|php|go|rs|java|kt|kts|swift|cs|cpp|cc|c|h|sh|bash|zsh|fish)$/iu;
const RISK_RANK: Readonly<Record<ChangeRisk, number>> = {
  mechanical: 0,
  behavioral: 1,
  'high-impact': 2,
};

/**
 * Raise, but never lower, the model's untrusted risk classification from the proposed paths.
 *
 * Tests, dependency metadata, CI, repository policy, schemas, and migrations can alter the safety
 * or meaning of verification itself, so they always need approval. Executable source is at least
 * behavioral; only non-executable edits can remain mechanical.
 */
export function classifyChangeRisk(
  declared: ChangeRisk,
  changes: readonly ProposedChange[],
): ChangeRisk {
  let inferred: ChangeRisk = 'mechanical';
  for (const change of changes) {
    const path = normalizePath(change.path);
    if (HIGH_IMPACT_PATHS.some((pattern) => pattern.test(path))) return 'high-impact';
    if (EXECUTABLE_SOURCE.test(path)) inferred = 'behavioral';
  }
  return RISK_RANK[declared] >= RISK_RANK[inferred] ? declared : inferred;
}

const MAX_ACCEPTANCE_CRITERIA = 20;
const MAX_CRITERION_LENGTH = 500;

/**
 * Bound the model's acceptance criteria before they become durable evidence.
 *
 * Criteria are untrusted model output rendered into reports and pull-request bodies, so they are
 * trimmed, emptied entries are dropped, and both count and length are capped.
 */
export function sanitizeAcceptanceCriteria(criteria: readonly string[] | undefined): string[] {
  if (!criteria) return [];
  return criteria
    .map((criterion) => criterion.trim())
    .filter((criterion) => criterion.length > 0)
    .slice(0, MAX_ACCEPTANCE_CRITERIA)
    .map((criterion) => truncateHead(criterion, MAX_CRITERION_LENGTH));
}

const LEADING_DOT_SLASH = /^(?:\.\/)+/u;

function normalizePath(path: string): string {
  return path.replaceAll('\\', '/').replace(LEADING_DOT_SLASH, '');
}

function describeFeedback(input: ReviewInput): string {
  if (input.trigger === 'proactive') return 'the pull-request diff proactively';
  if (input.trigger === 'issue') return 'the issue task';
  const items = input.items?.length ?? 0;
  if (items === 0) return '1 feedback item';
  return `${String(items)} feedback item(s)`;
}

function summarizeFailures(failures: readonly CheckResult[]): string {
  const perCheck = Math.max(1, Math.floor(MAX_FAILURE_CONTEXT / failures.length));
  return failures
    .map((check) => `${check.command}\n${truncateTail(check.stderr || check.stdout, perCheck)}`)
    .join('\n\n');
}
