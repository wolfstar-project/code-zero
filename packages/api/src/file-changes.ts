import { redactSecrets } from '@code-zero/shared';

import type { ChangedFileSnapshot } from './control-plane.js';

/**
 * Why a file has no text to show. A code, not a sentence: the runner's text stays on the server, and
 * each reader words the code in its own language. A base the runner could not read is `unreadable`.
 */
export type UnavailableCode = 'too-large' | 'binary' | 'not-utf8' | 'unreadable';

/** One changed file of a Task's proposed fix, as text on both sides of the change. */
export type TaskFileChange =
  | { readonly _tag: 'Added'; readonly path: string; readonly after: string }
  | { readonly _tag: 'Deleted'; readonly path: string; readonly before: string }
  | {
      readonly _tag: 'Modified';
      readonly path: string;
      readonly before: string;
      readonly after: string;
    }
  | { readonly _tag: 'Unavailable'; readonly path: string; readonly code: UnavailableCode };

/** The largest content shown as text, the same limit the runner applies to a base. */
const MAX_TEXT_BYTES = 512 * 1024;

type Decoded =
  | { readonly _tag: 'Text'; readonly text: string }
  | { readonly _tag: 'Unavailable'; readonly code: UnavailableCode };

/**
 * Each changed file of a snapshot as a change a reader can show as a diff.
 *
 * A file whose base was not recorded is left out, so a snapshot stored before the base was
 * recorded answers an empty list. Both sides are redacted: the stored base already was, and the
 * content after the change is stored as exact bytes, so it is redacted here before it leaves.
 */
export function taskFileChanges(
  snapshot: readonly ChangedFileSnapshot[] | undefined,
  secrets: readonly string[] = [],
): TaskFileChange[] {
  const changes: TaskFileChange[] = [];
  for (const file of snapshot ?? []) {
    const change = fileChange(file, secrets);
    if (change !== undefined) changes.push(change);
  }
  return changes;
}

function fileChange(
  { path, contentBase64, base }: ChangedFileSnapshot,
  secrets: readonly string[],
): TaskFileChange | undefined {
  if (base === undefined) return undefined;
  if (base._tag === 'Unavailable') return { _tag: 'Unavailable', path, code: 'unreadable' };
  if (contentBase64 === null) {
    if (base._tag === 'Absent') return undefined;
    return { _tag: 'Deleted', path, before: redactSecrets(base.content, secrets) };
  }
  const after = decode(contentBase64);
  if (after._tag === 'Unavailable') return { _tag: 'Unavailable', path, code: after.code };
  const shown = redactSecrets(after.text, secrets);
  if (base._tag === 'Absent') return { _tag: 'Added', path, after: shown };
  return { _tag: 'Modified', path, before: redactSecrets(base.content, secrets), after: shown };
}

function decode(contentBase64: string): Decoded {
  const bytes = Buffer.from(contentBase64, 'base64');
  if (bytes.byteLength > MAX_TEXT_BYTES) return { _tag: 'Unavailable', code: 'too-large' };
  if (bytes.includes(0)) return { _tag: 'Unavailable', code: 'binary' };
  // A fatal decoder throws on an invalid sequence; it is an expected outcome, so it is a value.
  // The byte order mark stays, as it does in the base the runner decoded.
  try {
    return {
      _tag: 'Text',
      text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
    };
  } catch {
    return { _tag: 'Unavailable', code: 'not-utf8' };
  }
}
