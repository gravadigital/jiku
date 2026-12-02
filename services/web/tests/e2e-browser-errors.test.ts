import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Page } from '@playwright/test';
import { collectBrowserErrors, isHostNetworkChange } from '../e2e/browser-errors';

function consoleMessage(type: string, text: string) {
  return { type: () => type, text: () => text } as Parameters<typeof isHostNetworkChange>[0];
}

describe('end-to-end console guard', () => {
  it('[672-AC-02] forgives the network change of the host Chromium logs as a console error', () => {
    expect(
      isHostNetworkChange(
        consoleMessage('error', 'Failed to load resource: net::ERR_NETWORK_CHANGED')
      )
    ).toBe(true);
  });

  it('[672-AC-02] still fails on any other console error, network ones included', () => {
    expect(
      isHostNetworkChange(
        consoleMessage(
          'error',
          'Failed to load resource: the server responded with a status of 500 (Internal Server Error)'
        )
      )
    ).toBe(false);
    expect(
      isHostNetworkChange(
        consoleMessage('error', 'Failed to load resource: net::ERR_CONNECTION_REFUSED')
      )
    ).toBe(false);
    expect(
      isHostNetworkChange(consoleMessage('error', 'TypeError: Cannot read properties of undefined'))
    ).toBe(false);
  });

  it('[672-AC-02] only console errors count as the forgiven network change', () => {
    expect(isHostNetworkChange(consoleMessage('warning', 'net::ERR_NETWORK_CHANGED'))).toBe(false);
  });
});

describe('collectBrowserErrors', () => {
  function fakePage() {
    const page = new EventEmitter();
    return { page, asPage: page as unknown as Page };
  }

  it('[672-AC-02] collects console errors and uncaught exceptions, skipping only the host network change', () => {
    const { page, asPage } = fakePage();
    const errors = collectBrowserErrors(asPage);

    page.emit(
      'console',
      consoleMessage('error', 'Failed to load resource: net::ERR_NETWORK_CHANGED')
    );
    page.emit(
      'console',
      consoleMessage('error', 'Failed to load resource: net::ERR_CONNECTION_REFUSED')
    );
    page.emit('console', consoleMessage('warning', 'a warning is not an error'));
    page.emit('pageerror', new Error('TypeError: x is undefined'));

    expect(errors).toEqual([
      'Failed to load resource: net::ERR_CONNECTION_REFUSED',
      'TypeError: x is undefined',
    ]);
  });

  it('[672-AC-02] an uncaught exception mentioning the network change still fails the test', () => {
    const { page, asPage } = fakePage();
    const errors = collectBrowserErrors(asPage);

    page.emit('pageerror', new Error('net::ERR_NETWORK_CHANGED'));

    expect(errors).toEqual(['net::ERR_NETWORK_CHANGED']);
  });
});
