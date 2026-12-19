import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const ANNA = { sub: '1001', email: 'anna@example.invalid', name: 'Anna Rossi' };
export const BRUNO = { sub: '1002', email: 'bruno@example.invalid', name: 'Bruno Verdi' };
export const ADMIN = { sub: '1003', email: 'admin@example.invalid', name: 'Admin' };
export const STRANGER = { sub: '1004', email: 'nobody@example.invalid', name: 'Nessuno' };

export async function reset(request) {
  const r = await request.post('/_e2e/reset');
  expect(r.ok()).toBeTruthy();
}

export async function signIn(page, who) {
  const q = new URLSearchParams(who).toString();
  expect((await page.request.get(`/_e2e/user?${q}`)).ok()).toBeTruthy();
  await page.goto('/');
  await page.getByRole('link', { name: 'Entra con Google' }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Ciao ${who.name.split(' ')[0]}!` })).toBeVisible();
}

// nothing wider than the screen: no sideways scrolling on a phone
export async function noSideScroll(page) {
  const { sw, cw, wide } = await page.evaluate(() => {
    const cw = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > cw + 1)
      .slice(0, 5).map((el) => `${el.tagName}.${el.className?.baseVal ?? el.className} ${Math.round(el.getBoundingClientRect().right)}`);
    return { sw: document.documentElement.scrollWidth, cw, wide };
  });
  expect(sw, `page wider than the screen: ${wide.join(', ')}`).toBeLessThanOrEqual(cw);
}

// every visible button and link is big enough for a thumb (WCAG 2.5.8 asks 24 px; the design system 44 px)
export async function bigTargets(page, min = 44) {
  const small = await page.evaluate((m) => [...document.querySelectorAll('button, a.ds-btn, a.row, .choice, .chip-btn')]
    .filter((el) => el.offsetParent !== null && !el.closest('.links, .rich, details'))
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && (r.height < m || r.width < m))
    .map(({ el, r }) => `${el.tagName}.${el.className} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`), min);
  expect(small, 'tap targets smaller than 44 px').toEqual([]);
}

// the bottom bar with the main action is on screen, above the home indicator
export async function dockOnScreen(page) {
  const dock = page.locator('.dock');
  await expect(dock).toBeVisible();
  const box = await dock.boundingBox();
  const vh = page.viewportSize().height;
  expect(box.y + box.height).toBeLessThanOrEqual(vh + 1);
}

export async function axe(page, label) {
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.waitForTimeout(100);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    const bad = res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    expect(bad, `axe ${label} (${scheme})`).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: null });
}

export async function shot(page, name) {
  if (!process.env.SHOTS) return;
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.waitForTimeout(100);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `e2e/shots/${test_project(page)}-${name}-${scheme}.png`, fullPage: false });
  }
  await page.emulateMedia({ colorScheme: null });
}

function test_project(page) {
  const vp = page.viewportSize();
  return `${vp.width}x${vp.height}`;
}
