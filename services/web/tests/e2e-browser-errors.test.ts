import { describe, expect, it } from 'vitest';
import { isHostNetworkChange } from '../e2e/browser-errors';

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
