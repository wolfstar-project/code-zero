import type { BaseContent } from '@code-zero/shared';
import { describe, expect, it } from 'vitest';

import { taskFileChanges } from './file-changes.js';

const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');
const text = (content: string): BaseContent => ({ _tag: 'Text', content });
const absent: BaseContent = { _tag: 'Absent' };

describe('taskFileChanges', () => {
  it('pairs the base with the content after the change', () => {
    expect(
      taskFileChanges([{ path: 'a.ts', contentBase64: b64('new'), base: text('old') }]),
    ).toEqual([{ _tag: 'Modified', path: 'a.ts', before: 'old', after: 'new' }]);
  });

  it('marks created and deleted files', () => {
    expect(
      taskFileChanges([
        { path: 'new.ts', contentBase64: b64('created'), base: absent },
        { path: 'old.ts', contentBase64: null, base: text('removed') },
      ]),
    ).toEqual([
      { _tag: 'Added', path: 'new.ts', after: 'created' },
      { _tag: 'Deleted', path: 'old.ts', before: 'removed' },
    ]);
  });

  it('reports a file whose content is not UTF-8 as unavailable', () => {
    const invalid = Buffer.from([0x61, 0xff, 0x62]).toString('base64');
    expect(taskFileChanges([{ path: 'a.bin', contentBase64: invalid, base: text('a') }])).toEqual([
      { _tag: 'Unavailable', path: 'a.bin', reason: expect.any(String) },
    ]);
  });

  it('reports a binary file as unavailable', () => {
    expect(
      taskFileChanges([{ path: 'a.bin', contentBase64: b64('a\0b'), base: absent }]),
    ).toMatchObject([{ _tag: 'Unavailable', path: 'a.bin' }]);
  });

  it('reports a file above 512 KiB after the change as unavailable', () => {
    const large = b64('a'.repeat(512 * 1024 + 1));
    expect(
      taskFileChanges([{ path: 'a.txt', contentBase64: large, base: text('a') }]),
    ).toMatchObject([{ _tag: 'Unavailable', path: 'a.txt' }]);
  });

  it('keeps the reason the runner gave for a base it could not read', () => {
    expect(
      taskFileChanges([
        {
          path: 'a.ts',
          contentBase64: b64('new'),
          base: {
            _tag: 'Unavailable',
            reason: 'The file is larger than 512 KiB at the base commit.',
          },
        },
      ]),
    ).toEqual([
      {
        _tag: 'Unavailable',
        path: 'a.ts',
        reason: 'The file is larger than 512 KiB at the base commit.',
      },
    ]);
  });

  it('redacts credentials on both sides of the change', () => {
    const secret = 'super-secret-value';
    expect(
      taskFileChanges(
        [{ path: 'a.ts', contentBase64: b64(`token ${secret}`), base: text('token old') }],
        [secret],
      ),
    ).toEqual([{ _tag: 'Modified', path: 'a.ts', before: 'token old', after: 'token [redacted]' }]);
  });

  it('returns nothing for a snapshot stored before the base was recorded', () => {
    expect(taskFileChanges([{ path: 'a.ts', contentBase64: b64('new') }])).toEqual([]);
    expect(taskFileChanges(undefined)).toEqual([]);
  });
});
