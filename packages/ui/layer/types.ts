/** One entry of a `CzMenu`. The tag decides what the entry does, so no entry can be both. */
export type MenuItem =
  | { _tag: 'action'; label: string; onSelect: () => void; danger?: boolean }
  | { _tag: 'link'; label: string; to: string }
  | { _tag: 'separator' };
