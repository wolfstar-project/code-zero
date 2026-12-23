import { describe, expect, it } from 'vitest';

import { inlineParts } from '../../modules/shared/utils/inline-code.js';

describe('inlineParts', () => {
  it('splits a message into text and code', () => {
    expect(inlineParts('run `a` now')).toEqual([
      { _tag: 'text', value: 'run ' },
      { _tag: 'code', value: 'a' },
      { _tag: 'text', value: ' now' },
    ]);
  });

  it('starts and ends with code without empty text around it', () => {
    expect(inlineParts('`a` and `b`')).toEqual([
      { _tag: 'code', value: 'a' },
      { _tag: 'text', value: ' and ' },
      { _tag: 'code', value: 'b' },
    ]);
  });

  it('keeps an unpaired backtick as text', () => {
    expect(inlineParts('a ` b')).toEqual([{ _tag: 'text', value: 'a ` b' }]);
    expect(inlineParts('`a` ` b')).toEqual([
      { _tag: 'code', value: 'a' },
      { _tag: 'text', value: ' ` b' },
    ]);
  });

  it('returns no part for an empty message', () => {
    expect(inlineParts('')).toEqual([]);
  });
});
