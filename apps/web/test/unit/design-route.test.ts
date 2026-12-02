import { describe, expect, it } from 'vitest';

import { designRoutes } from '../../config/design-route.js';

const DESIGN_PAGE = /dev\/pages\/design\.vue$/u;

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
