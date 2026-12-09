import { describe, expect, it } from 'vitest';

import { managesOrganization } from './roles.js';

describe('managesOrganization', () => {
  it.each(['owner', 'admin', 'member,owner', ' member , admin '])(
    'is true when %j holds a role that writes policy',
    (role) => {
      expect(managesOrganization(role)).toBe(true);
    },
  );

  it.each(['member', '', 'viewer', 'member,viewer'])('is false for %j', (role) => {
    expect(managesOrganization(role)).toBe(false);
  });

  it('is false when the Member has no role', () => {
    expect(managesOrganization(null)).toBe(false);
  });
});
