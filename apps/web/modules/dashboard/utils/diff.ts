import type { TaskFileChange } from '@code-zero/api';
import type { FindingLocation } from '@code-zero/shared';
import type { DiffLine } from '@code-zero/ui/layer/types';
import { structuredPatch } from 'diff';

/** One run of changed lines with its context. `oldStart` to `oldEnd` is the range on the base side. */
export interface DiffHunk {
  header: string;
  oldStart: number;
  oldEnd: number;
  lines: DiffLine[];
}

export type FileDiffView =
  | {
      readonly _tag: 'Diff';
      readonly path: string;
      readonly added: number;
      readonly removed: number;
      readonly hunks: readonly DiffHunk[];
      /**
       * Set when the only change at the end of the file is its final line break: the last line
       * reads the same on both sides, so the hunk shows an identical `-`/`+` pair.
       */
      readonly finalNewline: 'added' | 'removed' | null;
    }
  | { readonly _tag: 'Unavailable'; readonly path: string; readonly reason: string };

const DEFAULT_CONTEXT = 3;

/**
 * One changed file as numbered hunks. `context` is the number of unchanged lines kept around each
 * change. Line endings do not count as a change: a CRLF file reads as the same lines as an LF one.
 * An added file has one hunk of added lines, and a deleted file one hunk of removed lines.
 */
export function fileDiff(change: TaskFileChange, context: number = DEFAULT_CONTEXT): FileDiffView {
  if (change._tag === 'Unavailable') {
    return { _tag: 'Unavailable', path: change.path, reason: change.reason };
  }
  const before = change._tag === 'Added' ? '' : change.before;
  const after = change._tag === 'Deleted' ? '' : change.after;
  const patch = structuredPatch(change.path, change.path, before, after, undefined, undefined, {
    context,
    stripTrailingCr: true,
  });

  let added = 0;
  let removed = 0;
  const hunks = patch.hunks.map((hunk): DiffHunk => {
    let oldLine = hunk.oldStart;
    let newLine = hunk.newStart;
    const lines: DiffLine[] = [];
    for (const raw of hunk.lines) {
      const marker = raw.charAt(0);
      // The "\ No newline at end of file" marker describes the previous line; it is not a line.
      if (marker === '\\') continue;
      const text = raw.slice(1);
      if (marker === '+') {
        added += 1;
        lines.push({ _tag: 'added', text, newLine });
        newLine += 1;
      } else if (marker === '-') {
        removed += 1;
        lines.push({ _tag: 'removed', text, oldLine });
        oldLine += 1;
      } else {
        lines.push({ _tag: 'context', text, oldLine, newLine });
        oldLine += 1;
        newLine += 1;
      }
    }
    return {
      header: `@@ -${range(hunk.oldStart, hunk.oldLines)} +${range(hunk.newStart, hunk.newLines)} @@`,
      oldStart: hunk.oldStart,
      // A hunk that adds only has no base lines: its end is its start, which no Finding line meets.
      oldEnd: hunk.oldStart + Math.max(hunk.oldLines, 1) - 1,
      lines,
    };
  });
  return {
    _tag: 'Diff',
    path: change.path,
    added,
    removed,
    hunks,
    finalNewline: finalNewlineChange(before, after),
  };
}

const TRAILING_BREAK = /\r?\n$/;
const LINE_BREAK = /\r?\n/;

function lastLine(text: string): string {
  return text.replace(TRAILING_BREAK, '').split(LINE_BREAK).at(-1) ?? '';
}

function finalNewlineChange(before: string, after: string): 'added' | 'removed' | null {
  if (before === '' || after === '') return null;
  if (lastLine(before) !== lastLine(after)) return null;
  const hadBreak = TRAILING_BREAK.test(before);
  const hasBreak = TRAILING_BREAK.test(after);
  if (hadBreak === hasBreak) return null;
  return hasBreak ? 'added' : 'removed';
}

function range(start: number, count: number): string {
  return count === 1 ? String(start) : `${start},${count}`;
}

/**
 * The first hunk whose base range overlaps the Finding's lines, with the line to scroll to. A
 * Finding's lines refer to the base file, because the review reads the checkout before the fix.
 * Answers null when the Finding has no location or no hunk of its file covers it.
 */
export function hunkFor(
  diffs: readonly FileDiffView[],
  location: FindingLocation | null,
): { path: string; hunk: number; oldLine: number } | null {
  if (location === null) return null;
  for (const diff of diffs) {
    if (diff._tag !== 'Diff' || diff.path !== location.path) continue;
    const hunk = diff.hunks.findIndex(
      (candidate) =>
        candidate.oldEnd >= location.startLine &&
        candidate.oldStart <= location.endLine &&
        // A hunk with no base lines never covers a line.
        candidate.lines.some((line) => line.oldLine !== undefined),
    );
    const found = diff.hunks[hunk];
    if (found === undefined) continue;
    return {
      path: diff.path,
      hunk,
      oldLine: Math.min(Math.max(location.startLine, found.oldStart), found.oldEnd),
    };
  }
  return null;
}
