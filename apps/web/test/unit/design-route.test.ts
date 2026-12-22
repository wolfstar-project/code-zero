import { describe, expect, it } from 'vitest';

import { designRoutes, organizationDevRoutes } from '../../config/design-route.js';

const DESIGN_PAGE = /dev\/pages\/design\.vue$/u;
const BILLING_PAGE = /dev\/pages\/billing\.vue$/u;

describe('designRoutes', () => {
  it('adds no route to a production build', () => {
    expect(designRoutes(false)).toEqual([]);
  });

  it('serves the design page at /_design in development', () => {
    const [route] = designRoutes(true);
    expect(route?.path).toBe('/_design');
    expect(route?.file).toMatch(DESIGN_PAGE);
  });
});

describe('organizationDevRoutes', () => {
  it('adds no Billing route to a production build', () => {
    expect(organizationDevRoutes(false)).toEqual([]);
  });

  it('serves Billing as a child of the Organization page in development', () => {
    const [route] = organizationDevRoutes(true);
    expect(route?.path).toBe('billing');
    expect(route?.file).toMatch(BILLING_PAGE);
  });
});
