import type { FindingLocation } from '@code-zero/shared';
import { describe, expect, it } from 'vitest';

import { fileDiff, hunkFor, type FileDiffView } from './diff';

function diffOf(view: FileDiffView) {
  if (view._tag !== 'Diff') throw new Error('expected a Diff');
  return view;
}

function at(path: string, startLine: number, endLine: number): FindingLocation {
  return { path, startLine, endLine };
}

function numbered(count: number, prefix = 'line'): string {
  return Array.from({ length: count }, (_, index) => `${prefix}${index + 1}\n`).join('');
}

describe('fileDiff', () => {
  it('numbers both sides of a modified file', () => {
    const view = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb\nc\n', after: 'a\nB\nc\n' }),
    );

    expect(view).toMatchObject({ _tag: 'Diff', path: 'a.ts', added: 1, removed: 1 });
    expect(view.hunks[0]?.lines).toEqual([
      { _tag: 'context', text: 'a', oldLine: 1, newLine: 1 },
      { _tag: 'removed', text: 'b', oldLine: 2 },
      { _tag: 'added', text: 'B', newLine: 2 },
      { _tag: 'context', text: 'c', oldLine: 3, newLine: 3 },
    ]);
  });

  it('shows an added file as added lines', () => {
    const view = diffOf(fileDiff({ _tag: 'Added', path: 'new.ts', after: 'x\ny\n' }));

    expect(view).toMatchObject({ added: 2, removed: 0 });
    expect(view.hunks).toHaveLength(1);
    expect(view.hunks[0]?.lines).toEqual([
      { _tag: 'added', text: 'x', newLine: 1 },
      { _tag: 'added', text: 'y', newLine: 2 },
    ]);
  });

  it('shows a deleted file as removed lines', () => {
    const view = diffOf(fileDiff({ _tag: 'Deleted', path: 'old.ts', before: 'x\ny\n' }));

    expect(view).toMatchObject({ added: 0, removed: 2 });
    expect(view.hunks[0]?.lines).toEqual([
      { _tag: 'removed', text: 'x', oldLine: 1 },
      { _tag: 'removed', text: 'y', oldLine: 2 },
    ]);
    expect(view.hunks[0]).toMatchObject({ oldStart: 1, oldEnd: 2 });
  });

  it('passes an unavailable change through with its code', () => {
    expect(fileDiff({ _tag: 'Unavailable', path: 'big.bin', code: 'binary' })).toEqual({
      _tag: 'Unavailable',
      path: 'big.bin',
      code: 'binary',
    });
  });

  it('gives up on a change too large to compare and says so', () => {
    const view = fileDiff(
      {
        _tag: 'Modified',
        path: 'gen.ts',
        before: numbered(200, 'old'),
        after: numbered(200, 'new'),
      },
      3,
      50,
    );

    expect(view).toEqual({ _tag: 'Unavailable', path: 'gen.ts', code: 'too-complex' });
  });

  it('compares a change inside the limit', () => {
    const view = fileDiff(
      {
        _tag: 'Modified',
        path: 'a.ts',
        before: numbered(200),
        after: numbered(200).replace('line9\n', 'nine\n'),
      },
      3,
      50,
    );

    expect(view._tag).toBe('Diff');
  });

  it('shows a very large added file without comparing it', () => {
    const view = diffOf(
      fileDiff({ _tag: 'Added', path: 'gen.ts', after: numbered(60_000) }, 3, 10),
    );

    expect(view).toMatchObject({ added: 60_000, removed: 0 });
    expect(view.hunks[0]).toMatchObject({ header: '@@ -0,0 +1,60000 @@' });
  });

  it('keeps hunks apart when the changes are far from each other', () => {
    const before = numbered(30);
    const after = before.replace('line2\n', 'two\n').replace('line28\n', 'twenty-eight\n');
    const view = diffOf(fileDiff({ _tag: 'Modified', path: 'a.ts', before, after }));

    expect(view.hunks).toHaveLength(2);
    expect(view.hunks[0]).toMatchObject({ header: '@@ -1,5 +1,5 @@', oldStart: 1, oldEnd: 5 });
    expect(view.hunks[1]).toMatchObject({ oldStart: 25, oldEnd: 30 });
  });

  it('shows less context when asked', () => {
    const view = diffOf(
      fileDiff(
        {
          _tag: 'Modified',
          path: 'a.ts',
          before: numbered(9),
          after: numbered(9).replace('line5', 'five'),
        },
        1,
      ),
    );

    expect(view.hunks[0]?.lines.map((line) => line.text)).toEqual([
      'line4',
      'line5',
      'five',
      'line6',
    ]);
  });

  it('drops the no-newline marker and still numbers the lines', () => {
    const view = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb', after: 'a\nb\nc\n' }),
    );
    const texts = view.hunks.flatMap((hunk) => hunk.lines.map((line) => line.text));

    expect(texts.some((text) => text.includes('No newline'))).toBe(false);
    expect(view.hunks[0]?.lines.at(-1)).toMatchObject({ _tag: 'added', text: 'c', newLine: 3 });
  });

  it('handles a file without a final newline on the changed side', () => {
    const view = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb\n', after: 'a\nB' }),
    );
    const lines = view.hunks.flatMap((hunk) => hunk.lines);

    expect(lines).toEqual([
      { _tag: 'context', text: 'a', oldLine: 1, newLine: 1 },
      { _tag: 'removed', text: 'b', oldLine: 2 },
      { _tag: 'added', text: 'B', newLine: 2 },
    ]);
  });

  it('reads CRLF input as lines without a trailing carriage return', () => {
    const view = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\r\nb\r\n', after: 'a\r\nB\r\n' }),
    );

    expect(view).toMatchObject({ added: 1, removed: 1 });
    expect(view.hunks[0]?.lines.map((line) => line.text)).toEqual(['a', 'b', 'B']);
  });

  it('names a change of the final newline instead of leaving a no-op pair', () => {
    const added = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb', after: 'a\nb\n' }),
    );
    const removed = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb\n', after: 'a\nb' }),
    );
    const real = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb', after: 'a\nB\n' }),
    );
    const none = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb\n', after: 'a\nB\n' }),
    );

    expect(added.finalNewline).toBe('added');
    expect(removed.finalNewline).toBe('removed');
    // The last line changed too: the hunk shows that change, and the note adds the line break.
    expect(real.finalNewline).toBe('added');
    expect(none.finalNewline).toBeNull();
  });

  it('keeps the removed final newline when the last line changed too', () => {
    const view = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb\n', after: 'a\nc' }),
    );

    expect(view.finalNewline).toBe('removed');
  });

  it('names a line-ending-only change instead of an empty diff', () => {
    const toLf = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\r\nb\r\n', after: 'a\nb\n' }),
    );
    const toCrlf = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb\n', after: 'a\r\nb\r\n' }),
    );

    expect(toLf).toMatchObject({ added: 0, removed: 0, hunks: [], lineEndings: 'crlf-to-lf' });
    expect(toCrlf.lineEndings).toBe('lf-to-crlf');
  });

  it('keeps the line-ending note beside real edits', () => {
    const view = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\r\nb\r\n', after: 'a\nB\n' }),
    );

    expect(view.added).toBe(1);
    expect(view.lineEndings).toBe('crlf-to-lf');
  });

  it('reports no line-ending change when both sides use the same ending', () => {
    const crlf = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\r\nb\r\n', after: 'a\r\nB\r\n' }),
    );
    const none = diffOf(fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a', after: 'b' }));

    expect(crlf.lineEndings).toBeNull();
    expect(none.lineEndings).toBeNull();
  });

  it('names a change of only some line endings', () => {
    const view = diffOf(
      fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\nb\nc\n', after: 'a\r\nb\nc\n' }),
    );

    expect(view).toMatchObject({ hunks: [], lineEndings: 'mixed' });
  });

  it('answers no hunks for an unchanged file', () => {
    const view = diffOf(fileDiff({ _tag: 'Modified', path: 'a.ts', before: 'a\n', after: 'a\n' }));

    expect(view).toMatchObject({ added: 0, removed: 0, hunks: [] });
  });
});

describe('hunkFor', () => {
  const before = numbered(130);
  const after = before.replace('line115\n', 'patched\n');
  const session = fileDiff({ _tag: 'Modified', path: 'src/session.ts', before, after });
  const other = fileDiff({ _tag: 'Added', path: 'src/other.ts', after: 'x\n' });

  it('finds the hunk that covers a Finding', () => {
    expect(hunkFor([other, session], at('src/session.ts', 115, 115))).toEqual({
      path: 'src/session.ts',
      hunk: 0,
      oldLine: 115,
    });
  });

  it('finds no hunk for a Finding outside every change', () => {
    expect(hunkFor([session], at('src/session.ts', 10, 12))).toBeNull();
    expect(hunkFor([session], at('src/missing.ts', 115, 115))).toBeNull();
  });

  it('finds no hunk for a Finding without a location', () => {
    expect(hunkFor([session], null)).toBeNull();
  });

  it('picks the first hunk when a Finding spans two', () => {
    const wide = diffOf(
      fileDiff({
        _tag: 'Modified',
        path: 'a.ts',
        before: numbered(30),
        after: numbered(30).replace('line2\n', 'two\n').replace('line28\n', 'x\n'),
      }),
    );

    expect(hunkFor([wide], at('a.ts', 4, 26))).toEqual({ path: 'a.ts', hunk: 0, oldLine: 4 });
  });

  it('skips a file that has no base side to match', () => {
    expect(hunkFor([other], at('src/other.ts', 1, 1))).toBeNull();
    expect(
      hunkFor(
        [{ _tag: 'Unavailable', path: 'src/other.ts', code: 'binary' }],
        at('src/other.ts', 1, 1),
      ),
    ).toBeNull();
  });
});
