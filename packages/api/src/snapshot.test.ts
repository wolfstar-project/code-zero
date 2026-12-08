import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { execFileProcessRunner, LocalRunner } from '@code-zero/runner';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { snapshotChangedFiles } from './snapshot.js';

let checkout: string;

/** Run git in the temporary checkout, failing the test on a non-zero exit. */
async function git(...args: string[]): Promise<void> {
  const outcome = await execFileProcessRunner(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ],
    { cwd: checkout, timeoutMs: 30_000, maxOutputBytes: 1_000_000 },
  );
  if (outcome.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${outcome.stderr}`);
}

const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');

beforeEach(async () => {
  checkout = await mkdtemp(join(tmpdir(), 'code-zero-snapshot-'));
  await git('init', '--quiet');
  await writeFile(join(checkout, 'a.ts'), 'old\n', 'utf8');
  await writeFile(join(checkout, 'gone.ts'), 'removed\n', 'utf8');
  await git('add', '.');
  await git('commit', '--quiet', '-m', 'base');
});

afterEach(async () => {
  await rm(checkout, { recursive: true, force: true });
});

describe('snapshotChangedFiles', () => {
  it('records the base of each changed file beside its content after the change', async () => {
    const runner = new LocalRunner(checkout);
    const base = await runner.resolveBase();
    await writeFile(join(checkout, 'a.ts'), 'new\n', 'utf8');
    await writeFile(join(checkout, 'b.ts'), 'created\n', 'utf8');
    await rm(join(checkout, 'gone.ts'));

    await expect(snapshotChangedFiles(runner, ['a.ts', 'b.ts', 'gone.ts'], base)).resolves.toEqual([
      { path: 'a.ts', contentBase64: b64('new\n'), base: { _tag: 'Text', content: 'old\n' } },
      { path: 'b.ts', contentBase64: b64('created\n'), base: { _tag: 'Absent' } },
      { path: 'gone.ts', contentBase64: null, base: { _tag: 'Text', content: 'removed\n' } },
    ]);
  });

  it('reads the base from the commit captured when the Task started', async () => {
    const runner = new LocalRunner(checkout);
    const base = await runner.resolveBase();
    await writeFile(join(checkout, 'a.ts'), 'new\n', 'utf8');
    // A Check that commits moves HEAD; the recorded base must not move with it.
    await git('commit', '--quiet', '-am', 'a Check that commits');

    await expect(snapshotChangedFiles(runner, ['a.ts'], base)).resolves.toEqual([
      { path: 'a.ts', contentBase64: b64('new\n'), base: { _tag: 'Text', content: 'old\n' } },
    ]);
  });

  it('records why no base exists when the Task started without a commit', async () => {
    const runner = new LocalRunner(checkout);
    const reason = 'git could not resolve HEAD.';

    await expect(
      snapshotChangedFiles(runner, ['a.ts'], { _tag: 'Unavailable', reason }),
    ).resolves.toEqual([
      { path: 'a.ts', contentBase64: b64('old\n'), base: { _tag: 'Unavailable', reason } },
    ]);
  });
});
