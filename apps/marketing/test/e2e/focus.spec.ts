import { expect, test } from '@playwright/test';

// Tab moves focus between links only in Chromium; WebKit skips links unless the user opts in.
test.skip(({ browserName }) => browserName !== 'chromium', 'Tab reaches links in Chromium only');

test('keyboard focus draws the ink outline', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');

  const focus = await page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return null;
    // Resolve the token through the same computed-colour path as the outline, so formats match.
    const probe = document.createElement('span');
    probe.style.color = 'var(--cz-ink)';
    document.body.append(probe);
    const ink = getComputedStyle(probe).color;
    probe.remove();
    const style = getComputedStyle(active);
    return { tag: active.tagName, ink, color: style.outlineColor, style: style.outlineStyle };
  });

  expect(focus?.tag).toBe('A');
  expect(focus?.style).not.toBe('none');
  expect(focus?.color).toBe(focus?.ink);
});
