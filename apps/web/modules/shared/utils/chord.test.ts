import { describe, expect, it } from 'vitest';

import { createChordTracker, type ChordKeyEvent } from './chord';

const TIMEOUT_MS = 1000;

function press(
  key: string,
  timeStamp: number,
  modifiers: Partial<ChordKeyEvent> = {},
): ChordKeyEvent {
  return {
    key,
    timeStamp,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...modifiers,
  };
}

function tracker() {
  return createChordTracker({ prefix: 'g', ends: ['i', 'r', 't'], timeoutMs: TIMEOUT_MS });
}

describe('createChordTracker', () => {
  it('reports the end key that follows the prefix', () => {
    const chords = tracker();

    chords.observe(press('g', 0));
    chords.observe(press('r', 200));

    expect(chords.endsChord()).toBe(true);
  });

  it('does not report an end key pressed alone', () => {
    const chords = tracker();

    chords.observe(press('r', 200));

    expect(chords.endsChord()).toBe(false);
  });

  it('does not report a key that no chord ends with', () => {
    const chords = tracker();

    chords.observe(press('g', 0));
    chords.observe(press('j', 100));

    expect(chords.endsChord()).toBe(false);
  });

  it('forgets the prefix after the pause the sequences allow', () => {
    const chords = tracker();

    chords.observe(press('g', 0));
    chords.observe(press('r', TIMEOUT_MS + 1));

    expect(chords.endsChord()).toBe(false);
  });

  it('forgets the prefix once another key came between', () => {
    const chords = tracker();

    chords.observe(press('g', 0));
    chords.observe(press('j', 100));
    chords.observe(press('r', 200));

    expect(chords.endsChord()).toBe(false);
  });

  it('ignores a modifier pressed between the keys, like the sequences do', () => {
    const chords = tracker();

    chords.observe(press('g', 0));
    chords.observe(press('Shift', 50, { shiftKey: true }));
    chords.observe(press('r', 100));

    expect(chords.endsChord()).toBe(true);
  });

  it('does not treat a shortcut with a modifier as part of a chord', () => {
    const chords = tracker();

    chords.observe(press('g', 0));
    chords.observe(press('r', 100, { ctrlKey: true }));

    expect(chords.endsChord()).toBe(false);
  });

  it('answers for the latest key only', () => {
    const chords = tracker();

    chords.observe(press('g', 0));
    chords.observe(press('r', 100));
    chords.observe(press('r', 200));

    expect(chords.endsChord()).toBe(false);
  });
});
