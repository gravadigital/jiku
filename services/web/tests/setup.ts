import '@testing-library/jest-dom';
import { beforeEach } from 'vitest';

// What a listing asked (usePendingAddress) is module state: each case starts without it. The hook's
// module is imported lazily so that each test file's own mock of next/navigation applies to it.
beforeEach(async () => {
  const { resetPendingAddress } = await import('@/shared/hooks/usePendingAddress');
  resetPendingAddress();
});

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
