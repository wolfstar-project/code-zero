import { expect, mockAuthSession, test } from './test-utils.js';

const LOGIN_URL = /\/login/;
const DASHBOARD_URL = /\/$|\/\?/;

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
    await expect(page.getByRole('heading', { name: 'Control Plane', level: 1 })).toBeVisible();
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
});
