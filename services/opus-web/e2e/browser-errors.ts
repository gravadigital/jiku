import type { ConsoleMessage, Page } from '@playwright/test';

/**
 * Chromium logs this when the host's network changes under a running request (Docker creating or
 * removing a network, for one): it comes from the machine the test runs on, not from the product,
 * so it is the only console error the end-to-end tests forgive.
 */
const HOST_NETWORK_CHANGE = 'net::ERR_NETWORK_CHANGED';

export function isHostNetworkChange(message: Pick<ConsoleMessage, 'type' | 'text'>): boolean {
  return message.type() === 'error' && message.text().includes(HOST_NETWORK_CHANGE);
}

/**
 * Collects every console error and uncaught exception of the page, except a network change of the
 * host. The test asserts the list is empty at its end.
 */
export function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !isHostNetworkChange(message)) errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}
