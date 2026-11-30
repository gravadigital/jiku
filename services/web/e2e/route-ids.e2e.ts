import { expect, test } from '@playwright/test';

/**
 * #634 · An id the browser puts in a route of the internal frontend's server stays inside its
 * api route (634-AC-01). Next decodes the param, so `..%2Fclients%3F` arrives as `../clients?`:
 * forwarded as is, the preview of an attachment would become the api's client list, read with
 * the person's token. Now the id travels encoded and the api answers for an invalid id.
 */
test('[634-AC-01] a manipulated attachment id does not take the session token to another api route', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.locator('a[data-user="admin"]').click();
  await expect(page).toHaveURL(/localhost:3000\/projects/);

  const response = await page.request.get('/api/attachments/..%2Fclients%3F/preview', {
    maxRedirects: 0,
  });

  // Before the fix: 200 and the list of clients.
  expect(response.status()).toBe(400);
  const body = await response.json();
  expect(Array.isArray(body)).toBe(false);
  expect(body.code).toBe('invalid_id');
});
