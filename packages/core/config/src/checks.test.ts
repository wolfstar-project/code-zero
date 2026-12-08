import { describe, expect, it } from 'vitest';

import {
  assertExecutableCommand,
  discoverChecks,
  detectPackageManager,
  inferCheckKind,
  resolveChecks,
  type RepositoryProbe,
} from './checks.js';

const packageJson = JSON.stringify({
  scripts: {
    build: 'tsdown',
    lint: 'oxlint src',
    test: 'vitest run',
    typecheck: 'tsc --noEmit',
    postinstall: 'node setup.mjs',
  },
});

function probeWithScripts(scripts: Record<string, string>): RepositoryProbe {
  return { packageJson: JSON.stringify({ scripts }), lockfiles: [] };
}

describe('detectPackageManager', () => {
  it('prefers the packageManager field over a compatible lockfile', () => {
    expect(
      detectPackageManager({
        packageJson: JSON.stringify({ packageManager: 'aube@1.41.0' }),
        lockfiles: ['pnpm-lock.yaml'],
      }),
    ).toBe('aube');
  });

  it('falls back through supported lockfiles and then npm', () => {
    expect(detectPackageManager({ packageJson: null, lockfiles: ['aube-lock.yaml'] })).toBe('aube');
    expect(detectPackageManager({ packageJson: null, lockfiles: ['pnpm-workspace.yaml'] })).toBe(
      'pnpm',
    );
    expect(detectPackageManager({ packageJson: null, lockfiles: ['deno.lock'] })).toBe('deno');
    expect(detectPackageManager({ packageJson: null, lockfiles: [] })).toBe('npm');
  });
});

describe('discoverChecks', () => {
  it('returns the four native checks in lifecycle order', () => {
    expect(discoverChecks({ packageJson, lockfiles: ['pnpm-lock.yaml'] })).toEqual([
      { kind: 'lint', command: 'pnpm run lint' },
      { kind: 'typecheck', command: 'pnpm run typecheck' },
      { kind: 'test', command: 'pnpm run test' },
      { kind: 'build', command: 'pnpm run build' },
    ]);
  });

  it('only returns checks the repository actually declares', () => {
    const partial = JSON.stringify({ scripts: { test: 'vitest run' } });
    expect(discoverChecks({ packageJson: partial, lockfiles: ['package-lock.json'] })).toEqual([
      { kind: 'test', command: 'npm run test' },
    ]);
  });

  it('accepts an alternative script name for a kind', () => {
    const alternative = JSON.stringify({ scripts: { 'type-check': 'tsc --noEmit' } });
    expect(discoverChecks({ packageJson: alternative, lockfiles: [] })).toEqual([
      { kind: 'typecheck', command: 'npm run type-check' },
    ]);
  });

  it('uses the package manager native run command', () => {
    const denoPackage = JSON.stringify({
      packageManager: 'deno@2.4.0',
      scripts: { test: 'deno test' },
    });
    expect(discoverChecks({ packageJson: denoPackage, lockfiles: [] })).toEqual([
      { kind: 'test', command: 'deno task test' },
    ]);
  });

  it('recognizes the workspace package manager declared by Code Zero', () => {
    const aubePackage = JSON.stringify({
      packageManager: 'aube@1.41.0',
      scripts: { lint: 'aube run format:check && aube run lint' },
    });
    expect(discoverChecks({ packageJson: aubePackage, lockfiles: ['pnpm-lock.yaml'] })).toEqual([
      { kind: 'lint', command: 'aube run lint' },
    ]);
  });

  it('discovers nothing rather than guessing for a checkout without scripts', () => {
    expect(discoverChecks({ packageJson: null, lockfiles: ['pnpm-lock.yaml'] })).toEqual([]);
    expect(discoverChecks({ packageJson: '{ not json', lockfiles: [] })).toEqual([]);
    expect(discoverChecks({ packageJson: '{"scripts":{"test":"  "}}', lockfiles: [] })).toEqual([]);
  });
});

describe('Check kind', () => {
  it('records the kind of each discovered Check', () => {
    expect(discoverChecks(probeWithScripts({ lint: 'oxlint', test: 'vitest' }))).toEqual([
      { kind: 'lint', command: 'npm run lint' },
      { kind: 'test', command: 'npm run test' },
    ]);
  });

  it('infers the kind of a configured command from its script name', () => {
    expect(inferCheckKind('aube run typecheck')).toBe('typecheck');
    expect(inferCheckKind('pnpm test:unit')).toBe('test');
    expect(inferCheckKind('make verify')).toBeNull();
  });

  it('records a configured command with its inferred kind', () => {
    expect(resolveChecks(['aube run lint:ci', 'make verify'], probeWithScripts({}))).toEqual([
      { kind: 'lint', command: 'aube run lint:ci' },
      { kind: null, command: 'make verify' },
    ]);
  });
});

describe('resolveChecks', () => {
  it('prefers explicit configuration over discovery', () => {
    expect(resolveChecks(['make verify'], { packageJson, lockfiles: ['pnpm-lock.yaml'] })).toEqual([
      { kind: null, command: 'make verify' },
    ]);
  });

  it('falls back to discovery when nothing is configured', () => {
    expect(resolveChecks([], { packageJson, lockfiles: ['pnpm-lock.yaml'] })).toHaveLength(4);
  });
});

describe('assertExecutableCommand', () => {
  it('accepts a plain command with arguments and glob patterns', () => {
    expect(() => assertExecutableCommand('oxlint src/**/*.ts --deny-warnings')).not.toThrow();
  });

  it('rejects only empty commands and defers shell syntax to the runner', () => {
    // Shell semantics are owned by packages/core/runner, where ViteHub Shell analyzes every command
    // immediately before execution; configuration only enforces that a command exists at all.
    for (const command of [
      'pnpm test && pnpm build',
      'pnpm test; rm -rf .',
      'pnpm test | tee log',
      'pnpm test > out.txt',
      'echo $(whoami)',
      'echo `whoami`',
    ])
      expect(() => assertExecutableCommand(command)).not.toThrow();
    expect(() => assertExecutableCommand('   ')).toThrow('must not be empty');
  });
});
