import { describe, expect, it } from 'vitest';

import { links } from '../../modules/shared/utils/site.js';

describe('outbound links', () => {
  // Nothing on a public page should ever be able to downgrade a visitor to plain HTTP, and a link
  // that fails to parse renders as a dead anchor rather than an error anyone would notice.
  it.each(Object.entries(links))('%s is an absolute https URL', (_name, value) => {
    expect(URL.canParse(value)).toBe(true);
    expect(new URL(value).protocol).toBe('https:');
  });
});
