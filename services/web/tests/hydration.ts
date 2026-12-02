import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { vi } from 'vitest';
import type { ReactElement } from 'react';

/**
 * Renders `element` to HTML with the clock at `serverTime`, as Next does on the server, then
 * hydrates that HTML with the clock at `clientTime`, as the browser does. Returns the errors
 * React reported while hydrating (a mismatch is error #418) and the container, hydrated.
 *
 * `element` is a factory so each side gets its own tree (and its own providers).
 */
export async function hydrateAcrossClocks(
  element: () => ReactElement,
  { serverTime, clientTime }: { serverTime: Date; clientTime: Date }
): Promise<{ errors: unknown[]; container: HTMLElement }> {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(serverTime);
    const html = renderToString(element());

    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.appendChild(container);

    vi.setSystemTime(clientTime);
    const errors: unknown[] = [];
    const consoleError = vi.spyOn(console, 'error').mockImplementation((...args) => {
      if (args.some((arg) => String(arg).includes('Hydration'))) errors.push(args[0]);
    });
    try {
      await act(async () => {
        hydrateRoot(container, element(), {
          onRecoverableError: (error) => errors.push(error),
        });
      });
    } finally {
      consoleError.mockRestore();
    }
    return { errors, container };
  } finally {
    vi.useRealTimers();
  }
}
