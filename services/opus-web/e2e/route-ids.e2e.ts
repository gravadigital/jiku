import { expect, test } from '@playwright/test';

/**
 * #634 · The portal's proxy never leaves `/api/opus/*` (DEC-T09). Next decodes each segment of
 * the catch-all, so `..%2F..%2Fclients` arrives as `../../clients`: joined as is, the target would
 * be the team's `/api/clients`, read with the session's token. Now each segment travels encoded
 * and the request stays a portal route, which does not exist.
 */
test('[DEC-T09] a manipulated segment does not take the portal proxy out of the portal routes', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar sesión|Ingresar/ }).click();
  await expect(page).toHaveURL(/idp\.localhost:9400\/oauth\/v2\/authorize/);
  // A team member, who may read the clients through the team api: the escape would answer 200.
  await page.locator('a[data-user="user"]').click();
  await page.waitForURL(/localhost:3001\/(?!login)/);

  const response = await page.request.get('/api/opus/projects/..%2F..%2Fclients');

  // Before the fix: 200 and the list of clients.
  expect(response.status()).toBe(404);
});
