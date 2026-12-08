import type { BaseCommit, Runner } from '@code-zero/runner';

import type { ChangedFileSnapshot } from './control-plane.js';

/**
 * Read each changed file's final content, and its content at `base`, through the Task's own
 * boundary.
 *
 * The snapshot is captured the moment a Task finishes, while the runner's lease is still held, so a
 * later publication reads exactly what the Task verified rather than whatever the checkout holds by
 * the time someone gets around to publishing it. `base` is the commit `Runner.resolveBase` named
 * when the Task started: the pull-request head for a webhook Task. A Check that commits later does
 * not move it. A CLI Task over uncommitted edits shows those edits inside its diff.
 */
export async function snapshotChangedFiles(
  runner: Runner,
  paths: readonly string[],
  base: BaseCommit,
): Promise<ChangedFileSnapshot[]> {
  const files: ChangedFileSnapshot[] = [];
  for (const path of paths) {
    const contentBase64 = (await runner.exists(path))
      ? Buffer.from(await runner.readBytes(path)).toString('base64')
      : null;
    files.push({
      path,
      contentBase64,
      base:
        base._tag === 'Commit'
          ? await runner.readBase(path, base.id)
          : { _tag: 'Unavailable', reason: base.reason },
    });
  }
  return files;
}
