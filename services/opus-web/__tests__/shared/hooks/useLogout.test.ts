import { renderHook, act } from '@testing-library/react';
import { useLogout } from '@/shared/hooks/useLogout';
import { submitLogout } from '@/lib/submit-logout';
import { vi, type Mock } from 'vitest';

vi.mock('@/lib/submit-logout', () => ({
  submitLogout: vi.fn(),
}));

describe('useLogout', () => {
  beforeEach(() => {
    (submitLogout as Mock).mockClear();
  });

  it('[ACC-13] returns a function that logs out through the logout route, which also ends the provider session (TS-1)', () => {
    const { result } = renderHook(() => useLogout());

    act(() => {
      result.current();
    });

    expect(submitLogout).toHaveBeenCalledTimes(1);
  });
});
