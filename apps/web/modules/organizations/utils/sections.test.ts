import { describe, expect, it } from 'vitest';

import { organizationSections } from './sections.js';

describe('organizationSections', () => {
  it('offers General and Members alone without the service or the admin role', () => {
    expect(
      organizationSections({ dev: false, installations: false, deploymentAdmin: false }),
    ).toEqual(['general', 'members']);
  });

  it('offers all five on the development server, Billing last', () => {
    expect(organizationSections({ dev: true, installations: true, deploymentAdmin: true })).toEqual(
      ['general', 'members', 'installations', 'deployment', 'billing'],
    );
  });

  it('never offers Billing outside the development server', () => {
    expect(
      organizationSections({ dev: false, installations: true, deploymentAdmin: true }),
    ).toEqual(['general', 'members', 'installations', 'deployment']);
  });
});
