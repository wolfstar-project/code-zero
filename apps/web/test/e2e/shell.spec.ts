import { seedDashboard } from './fixtures/dashboard.js';
import { expect, mockAuthSession, test } from './test-utils.js';

const PAGES = [
  '/',
  '/audit',
  '/organization/general',
  '/organization/members',
  '/organization/deployment',
  '/settings',
];

const LOGIN_URL = /\/login/;
const GENERAL_URL = /\/organization\/general$/;
const DEPLOYMENT_URL = /\/organization\/deployment$/;
const MEMBERS_URL = /\/organization\/members$/;
const HOME_URL = /\/$/;
const AUDIT_URL = /\/audit$/;

test.describe('Shell routes', () => {
  // Task 10 adds '/settings/profile'.
  for (const path of PAGES) {
    test(`sends a guest from ${path} to the sign-in page`, async ({ page, goto }) => {
      await mockAuthSession(page, false);
      await goto(path, { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(LOGIN_URL);
    });
  }

  test('sends /organization to its first section and keeps /settings on Deployment', async ({
    page,
    goto,
  }) => {
    await mockAuthSession(page, true);
    await goto('/organization', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(GENERAL_URL);

    await goto('/settings', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(DEPLOYMENT_URL);
  });

  test('moves between the Organization sections with the tabs', async ({ page, goto }) => {
    await mockAuthSession(page, true);
    await goto('/organization/general', { waitUntil: 'networkidle' });

    await page.getByRole('tab', { name: 'Deployment' }).click();
    await expect(page).toHaveURL(DEPLOYMENT_URL);
    await page.getByRole('tab', { name: 'Members' }).click();
    await expect(page).toHaveURL(MEMBERS_URL);
  });

  test.describe('keyboard', () => {
    test.beforeEach(async ({ page }) => {
      await mockAuthSession(page, true);
    });

    test('opens Inbox with g then i and Audit log with g then l', async ({ page, goto }) => {
      await goto('/organization/deployment', { waitUntil: 'networkidle' });

      await page.keyboard.press('g');
      await page.keyboard.press('i');
      await expect(page).toHaveURL(HOME_URL);

      await page.keyboard.press('g');
      await page.keyboard.press('l');
      await expect(page).toHaveURL(AUDIT_URL);

      await page.keyboard.press('g');
      await page.keyboard.press('o');
      await expect(page).toHaveURL(GENERAL_URL);
    });
  });

  test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('opens the drawer and reaches every entry', async ({ page, goto }) => {
      await mockAuthSession(page, true);
      await seedDashboard(page, 'busy');
      await goto('/', { waitUntil: 'networkidle' });

      const sidebar = page.locator('#app-sidebar');
      await expect(sidebar).toBeHidden();
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await expect(sidebar).toBeVisible();

      const entries = sidebar.getByRole('navigation').getByRole('link');
      const count = await entries.count();
      expect(count).toBeGreaterThanOrEqual(2);
      for (let index = 0; index < count; index += 1) {
        const box = await entries.nth(index).boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      await sidebar.getByRole('link', { name: 'Audit log' }).click();
      await expect(page).toHaveURL(AUDIT_URL);
      await expect(sidebar).toBeHidden();
    });

    test('gives the Organization tabs a 44 px touch target', async ({ page, goto }) => {
      await mockAuthSession(page, true);
      await goto('/organization/general', { waitUntil: 'networkidle' });

      const tabs = page.getByRole('tab');
      expect(await tabs.count()).toBe(3);
      for (let index = 0; index < 3; index += 1) {
        const box = await tabs.nth(index).boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
    });
  });
});
