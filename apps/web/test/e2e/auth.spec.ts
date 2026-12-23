import type { Locator, Page } from '@playwright/test';

import { expect, mockAuthSession, test } from './test-utils.js';

const LOGIN_URL = /\/login/;
const DASHBOARD_URL = /\/$|\/\?/;
const THEME_TOGGLE = /^Switch to (light|dark) mode$/;

test.describe('Authentication', () => {
  test('sends an unauthenticated visitor to the login page', async ({ page, goto }) => {
    await mockAuthSession(page, false);

    await goto('/', { waitUntil: 'networkidle' });

    await expect(page).toHaveURL(LOGIN_URL);
    await expect(page.getByRole('heading', { name: 'Sign in', level: 1 })).toBeVisible();
  });

  test('returns to the install callback with its query after sign-in', async ({ page, goto }) => {
    // The account has to exist before the visitor signs in; the session cookie is then dropped.
    await mockAuthSession(page, true);
    await mockAuthSession(page, false);
    const callback =
      '/onboarding/github/callback?installation_id=1&code=c&state=s&setup_action=install';

    await goto(callback, { waitUntil: 'networkidle' });

    await expect(page).toHaveURL(LOGIN_URL);
    await page.getByLabel('Email').fill('e2e-operator@example.test');
    await page.getByLabel('Password').fill('e2e-test-password-not-a-secret');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/onboarding/github/callback' &&
        url.search === callback.slice(callback.indexOf('?')),
    );
  });

  test('keeps an authenticated visitor off the login page', async ({ page, goto }) => {
    await mockAuthSession(page, true);

    await goto('/login', { waitUntil: 'networkidle' });

    await expect(page).toHaveURL(DASHBOARD_URL);
    await expect(page.getByRole('heading', { name: 'Inbox', level: 1 })).toBeVisible();
  });

  test('shows the signed-in operator and a sign-out control', async ({ page, goto }) => {
    await mockAuthSession(page, true);

    await goto('/', { waitUntil: 'networkidle' });

    await expect(page.getByText('Operator', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Signed in as Operator' }).click();
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
  });

  test('hides disabled sign-in methods on the login page', async ({ page, goto }) => {
    await mockAuthSession(page, false);

    await goto('/login', { waitUntil: 'networkidle' });

    // Signup and GitHub OAuth are off by default in `defaultAuthConfig`, so neither affordance
    // should be offered.
    await expect(page.getByRole('button', { name: 'Create account' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continue with GitHub' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  });

  test('lets a signed-out person change the language and the theme', async ({ page, goto }) => {
    await mockAuthSession(page, false);
    await goto('/login', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();

    await page.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('option', { name: 'Italiano' }).click();
    await expect(page.getByRole('heading', { name: 'Accedi', level: 1 })).toBeVisible();
  });

  // The other sign-in pages. `/device` needs a session; the Invitation lookup is mocked, because
  // the preview server holds no Invitation.
  const phonePages: readonly {
    readonly path: string;
    readonly signedIn: boolean;
    readonly controls: (page: Page) => readonly Locator[];
  }[] = [
    {
      path: '/signup',
      signedIn: false,
      controls: (page) => [
        page.getByLabel('Name'),
        page.getByLabel('Email'),
        page.getByLabel('Password'),
        page.getByRole('button', { name: 'Create account' }),
        page.getByRole('link', { name: 'Already have an account?' }),
      ],
    },
    {
      path: '/two-factor',
      signedIn: false,
      controls: (page) => [
        page.getByRole('textbox'),
        page.getByRole('button', { name: 'Verify' }),
        page.getByRole('button', { name: 'Use a backup code instead' }),
      ],
    },
    {
      path: '/invite?token=e2e-invitation',
      signedIn: false,
      controls: (page) => [
        page.getByLabel('Email'),
        page.getByLabel('Name'),
        page.getByLabel('Password'),
        page.getByRole('button', { name: 'Create account' }),
      ],
    },
    {
      path: '/device',
      signedIn: true,
      controls: (page) => [
        page.getByRole('textbox'),
        page.getByRole('button', { name: 'Continue' }),
      ],
    },
  ];
  for (const { path, signedIn, controls } of phonePages) {
    test(`fits ${path} on a phone with 44 px controls`, async ({ page, goto }) => {
      await mockAuthSession(page, signedIn);
      await page.route('**/api/auth/invite/get*', (request) =>
        request.fulfill({
          json: {
            nextAction: 'SIGN_UP',
            requiredFields: ['email', 'name', 'password'],
            organizationName: 'Acme',
          },
        }),
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await goto(path, { waitUntil: 'networkidle' });

      for (const control of [
        page.getByRole('combobox', { name: 'Language' }),
        page.getByRole('button', { name: THEME_TOGGLE }),
        ...controls(page),
      ]) {
        await expect(control).toBeVisible();
        const box = await control.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
    });
  }

  test('fits a phone with 44 px controls and submits with Enter', async ({ page, goto }) => {
    await mockAuthSession(page, false);
    await page.setViewportSize({ width: 390, height: 844 });
    await goto('/login', { waitUntil: 'networkidle' });

    const controls = [
      page.getByRole('combobox', { name: 'Language' }),
      page.getByRole('button', { name: THEME_TOGGLE }),
      page.getByLabel('Email'),
      page.getByLabel('Password'),
      page.getByRole('button', { name: 'Sign in' }),
      page.getByRole('link', { name: 'Need an account?' }),
    ];
    for (const control of controls) {
      const box = await control.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);

    await page.getByLabel('Email').fill('nobody@example.test');
    await page.getByLabel('Password').fill('wrong-password-not-a-secret');
    await page.getByLabel('Password').press('Enter');
    await expect(page.getByRole('alert')).toHaveText(
      'That email and password combination is not valid.',
    );
  });
});
