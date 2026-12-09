import type { TaskFileChange, UnavailableCode } from '@code-zero/api';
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
      /** What the change did to the file; a file with no hunk reads differently by kind. */
      readonly kind: TaskFileChange['_tag'];
      readonly added: number;
      readonly removed: number;
      readonly hunks: readonly DiffHunk[];
      /**
       * Set when the only change at the end of the file is its final line break: the last line
       * reads the same on both sides, so the hunk shows an identical `-`/`+` pair.
       */
      readonly finalNewline: 'added' | 'removed' | null;
      /**
       * Set when the dominant line ending differs between the two sides. The hunks read lines
       * without their endings, so a rewrite of every ending shows no hunk at all.
       */
      readonly lineEndings: LineEndingChange | null;
    }
  | { readonly _tag: 'Unavailable'; readonly path: string; readonly code: UnavailableViewCode };

/** The server's codes, plus the one this module adds when a comparison costs too much. */
export type UnavailableViewCode = UnavailableCode | 'too-complex';

const DEFAULT_CONTEXT = 3;
/**
 * The most added plus removed lines a comparison may take. The cost grows with its square, so a
 * generated file rewritten in full cannot hold the tab. A bail-out shows as `too-complex`.
 */
const MAX_EDIT_LENGTH = 4_000;

/**
 * One changed file as numbered hunks. `context` is the number of unchanged lines kept around each
 * change. Line endings do not count as a change: a CRLF file reads as the same lines as an LF one.
 * An added file has one hunk of added lines, and a deleted file one hunk of removed lines.
 */
export function fileDiff(
  change: TaskFileChange,
  context: number = DEFAULT_CONTEXT,
  maxEditLength: number = MAX_EDIT_LENGTH,
): FileDiffView {
  if (change._tag === 'Unavailable') {
    return { _tag: 'Unavailable', path: change.path, code: change.code };
  }
  const before = change._tag === 'Added' ? '' : change.before;
  const after = change._tag === 'Deleted' ? '' : change.after;
  // An added or deleted file is one hunk by definition: no comparison, so no cost to bound.
  const patch =
    change._tag === 'Modified'
      ? structuredPatch(change.path, change.path, before, after, undefined, undefined, {
          context,
          stripTrailingCr: true,
          maxEditLength,
        })
      : wholeFilePatch(before, after);
  if (patch === undefined) return { _tag: 'Unavailable', path: change.path, code: 'too-complex' };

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
    kind: change._tag,
    added,
    removed,
    hunks,
    finalNewline: finalNewlineChange(before, after),
    lineEndings: lineEndingChange(before, after),
  };
}

interface Patch {
  hunks: readonly {
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
    lines: string[];
  }[];
}

/** The patch of a file that has no other side: every line is added, or every line is removed. */
function wholeFilePatch(before: string, after: string): Patch {
  const marker = before === '' ? '+' : '-';
  const text = before === '' ? after : before;
  if (text === '') return { hunks: [] };
  const lines = text.replace(TRAILING_BREAK, '').split(LINE_BREAK);
  const body = lines.map((line) => `${marker}${line.replace(TRAILING_CR, '')}`);
  return {
    hunks: [
      marker === '+'
        ? { oldStart: 0, oldLines: 0, newStart: 1, newLines: lines.length, lines: body }
        : { oldStart: 1, oldLines: lines.length, newStart: 0, newLines: 0, lines: body },
    ],
  };
}

const TRAILING_BREAK = /\r?\n$/;
const LINE_BREAK = /\r?\n/;
const TRAILING_CR = /\r$/;

function finalNewlineChange(before: string, after: string): 'added' | 'removed' | null {
  if (before === '' || after === '') return null;
  const hadBreak = TRAILING_BREAK.test(before);
  const hasBreak = TRAILING_BREAK.test(after);
  if (hadBreak === hasBreak) return null;
  return hasBreak ? 'added' : 'removed';
}

/** The ending most of the lines use, or null when the text has no line break. */
function dominantEnding(text: string): 'crlf' | 'lf' | null {
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  const lf = (text.match(/\n/g)?.length ?? 0) - crlf;
  if (crlf === 0 && lf === 0) return null;
  return crlf > lf ? 'crlf' : 'lf';
}

/**
 * `mixed`: the text is the same apart from the endings of some lines, and most lines keep their
 * ending. The diff compares lines without their endings, so without this the file reads unchanged.
 */
type LineEndingChange = 'crlf-to-lf' | 'lf-to-crlf' | 'mixed';

function lineEndingChange(before: string, after: string): LineEndingChange | null {
  const was = dominantEnding(before);
  const is = dominantEnding(after);
  if (was !== null && is !== null && was !== is)
    return was === 'crlf' ? 'crlf-to-lf' : 'lf-to-crlf';
  if (before !== after && toLf(before) === toLf(after)) return 'mixed';
  return null;
}

function toLf(text: string): string {
  return text.replaceAll('\r\n', '\n');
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
