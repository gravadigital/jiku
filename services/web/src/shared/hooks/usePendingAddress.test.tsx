import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePendingAddress } from './usePendingAddress';

const push = vi.fn();
const replace = vi.fn();
let address = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => '/requirements',
  useSearchParams: () => address,
}));

describe('usePendingAddress (LIS-04)', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    address = new URLSearchParams();
  });

  it('[LIS-04] reads what was asked until the address moves, so a second change keeps the first', () => {
    const { result } = renderHook(() => usePendingAddress());
    act(() => result.current.navigate('sort=priority'));
    expect(push).toHaveBeenLastCalledWith('/requirements?sort=priority', { scroll: false });
    // The navigation has not landed: the screen still renders the address, and the next change
    // starts from what was asked.
    expect(result.current.params.get('sort')).toBeNull();
    expect(result.current.latest().get('sort')).toBe('priority');
    act(() => result.current.navigate('sort=priority&limit=10', { replace: true }));
    expect(replace).toHaveBeenLastCalledWith('/requirements?sort=priority&limit=10', {
      scroll: false,
    });
  });

  it('[LIS-04] once the address moves it is the truth again, also when going back to the first one', () => {
    const { result, rerender } = renderHook(() => usePendingAddress());
    act(() => result.current.navigate('sort=priority'));
    address = new URLSearchParams('sort=priority');
    rerender();
    expect(result.current.params.get('sort')).toBe('priority');
    expect(result.current.latest().get('sort')).toBe('priority');
    // Back: the old address, which says nothing of the order.
    window.dispatchEvent(new PopStateEvent('popstate'));
    address = new URLSearchParams();
    rerender();
    expect(result.current.params.get('sort')).toBeNull();
    expect(result.current.latest().get('sort')).toBeNull();
  });

  it('[LIS-04] an address that goes back by itself after landing is asked once more', () => {
    const { result, rerender } = renderHook(() => usePendingAddress());
    act(() => result.current.navigate('sort=priority'));
    address = new URLSearchParams('sort=priority');
    rerender();
    // A Server Action answered late takes the address back.
    address = new URLSearchParams();
    rerender();
    expect(replace).toHaveBeenLastCalledWith('/requirements?sort=priority', { scroll: false });
    expect(result.current.latest().get('sort')).toBe('priority');
    // Only once.
    address = new URLSearchParams('sort=priority');
    rerender();
    address = new URLSearchParams();
    rerender();
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('[LIS-04] going back in the history forgets what was asked', () => {
    const { result, rerender } = renderHook(() => usePendingAddress());
    act(() => result.current.navigate('sort=priority'));
    address = new URLSearchParams('sort=priority');
    rerender();
    window.dispatchEvent(new PopStateEvent('popstate'));
    address = new URLSearchParams();
    rerender();
    expect(replace).not.toHaveBeenCalled();
    expect(result.current.latest().get('sort')).toBeNull();
  });

  it('another path is navigated to without remembering it', () => {
    const { result } = renderHook(() => usePendingAddress());
    act(() => result.current.navigate('x=1', { path: '/docs' }));
    expect(push).toHaveBeenLastCalledWith('/docs?x=1', { scroll: false });
    expect(result.current.latest().get('x')).toBeNull();
  });
});
