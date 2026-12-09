/**
 * One entry of a `CzMenu`. The tag decides what the entry does, so no entry can be both.
 *
 * `checked` turns an action into a choice among several: `true` marks the current one. Leave it out
 * for a plain action.
 */
export type MenuItem =
  | { _tag: 'action'; label: string; onSelect: () => void; danger?: boolean; checked?: boolean }
  | { _tag: 'link'; label: string; to: string }
  | { _tag: 'separator' };

/** The stored state of a Task. `needs-human` is labelled `needs you`; see `GLOSSARY.md`. */
export type TaskState = 'queued' | 'running' | 'completed' | 'needs-human' | 'failed';

/** One column of a `CzDataTable`. `align: 'end'` is for numbers and timestamps. */
export interface DataTableColumn {
  key: string;
  label: string;
  align?: 'start' | 'end';
}

/**
 * One line of a `CzDiff`. The tag decides the marker: `+` added, `-` removed, a space otherwise.
 * The 1-based line numbers are optional: a `CzDiff` shows a number gutter when any line has one.
 * A removed line has only `oldLine`, an added line only `newLine`.
 */
export interface DiffLine {
  _tag: 'context' | 'added' | 'removed';
  text: string;
  oldLine?: number;
  newLine?: number;
}
