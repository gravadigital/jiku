import { expect, test } from '@playwright/test';
import { collectBrowserErrors } from './browser-errors';

/**
 * Main path of the internal frontend: a person of the team signs in through the identity
 * provider (the fake one of the local stack, the same code flow with PKCE as Zitadel) and lands
 * on the application, with no error in the browser console.
 */
test('an internal user signs in and reaches the application', async ({ page }) => {
  const errors = collectBrowserErrors(page);

  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();

  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="admin"]').click();

  await expect(page).toHaveURL(/localhost:3000\/(?!login)/);
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: '../../reports/screenshots/adoption/web-home.png', fullPage: true });
  await expect(page.getByRole('heading', { name: 'Proyectos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});

/**
 * #687 · On a 390 px wide screen the «Acceso no autorizado» message keeps a margin from both
 * edges of the screen instead of touching the left one.
 */
test('[687-AC-02] «Acceso no autorizado» keeps its message off the edges of a 390 px screen', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page);
  const MARGIN = 16;

  await page.goto('/login');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  await page.locator('a[data-user="external"]').click();
  await expect(page).toHaveURL(/localhost:3000\/unauthorized/);

  const viewport = { width: 390, height: 844 };
  await page.setViewportSize(viewport);
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: '../../reports/screenshots/687/web-unauthorized-mobile.png' });

  for (const element of [
    page.getByRole('heading', { name: 'Tu cuenta no tiene permisos para esta aplicación' }),
    page.getByText(/Iniciaste sesión con una cuenta de usuario externo/),
    page.getByRole('button', { name: 'Cerrar sesión' }),
  ]) {
    await expect(element).toBeVisible();
    const box = (await element.boundingBox())!;
    expect(box.x, 'left margin').toBeGreaterThanOrEqual(MARGIN);
    expect(viewport.width - (box.x + box.width), 'right margin').toBeGreaterThanOrEqual(MARGIN);
  }
  expect(errors, errors.join('\n')).toEqual([]);
});
