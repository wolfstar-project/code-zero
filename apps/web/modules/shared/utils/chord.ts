/** The part of a `KeyboardEvent` a chord needs, so a test can build one without a DOM. */
export interface ChordKeyEvent {
  key: string;
  timeStamp: number;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export interface ChordTracker {
  /** Feed every `keydown`, before any binding sees it. */
  observe: (event: ChordKeyEvent) => void;
  /** Whether the key last observed is the second key of a chord, such as the `r` of `g r`. */
  endsChord: () => boolean;
}

const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph']);

/**
 * Follows a two-key chord (`g` then one of `ends`) from outside the hotkeys library.
 *
 * The library runs a sequence and a single key as separate listeners, and a sequence forgets its
 * progress on the very key that completes it. A page that binds `r` alone cannot tell, from the
 * library, that this `r` belongs to `g r`. This tracker sees the key first and keeps the answer
 * until the next one.
 *
 * Like the library's sequences, it ignores a modifier pressed on its own and drops the prefix
 * after `timeoutMs` or after any other key.
 */
export function createChordTracker(options: {
  prefix: string;
  ends: readonly string[];
  timeoutMs: number;
}): ChordTracker {
  const ends = new Set(options.ends.map((end) => end.toLowerCase()));
  let prefixAt: number | null = null;
  let ending = false;

  return {
    observe(event) {
      if (MODIFIER_KEYS.has(event.key)) return;
      const key = event.key.toLowerCase();
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
      const prefixed = prefixAt !== null && event.timeStamp - prefixAt <= options.timeoutMs;
      ending = plain && prefixed && ends.has(key);
      prefixAt = plain && key === options.prefix.toLowerCase() ? event.timeStamp : null;
    },
    endsChord: () => ending,
  };
}
