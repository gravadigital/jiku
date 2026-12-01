import { describe, it, expect, vi, type Mock } from 'vitest';
import { apiClient } from '@/lib/axios';
import { requirementsApi } from './requirementsApi';

vi.mock('@/lib/axios', () => ({
  apiClient: {
    get: vi.fn(async () => ({ data: [] })),
    post: vi.fn(async () => ({ data: {} })),
    patch: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: {} })),
  },
}));

describe('requirementsApi', () => {
  it('[668-AC-02] no method calls the nonexistent /requirements/{id}/comment route (comments go through commentsApi)', async () => {
    for (const method of Object.values(requirementsApi)) {
      await (method as (...args: unknown[]) => Promise<unknown>)(1, { status: [] }, 'u-1');
    }

    const urls = (['get', 'post', 'patch', 'delete'] as const).flatMap((verb) =>
      (apiClient[verb] as unknown as Mock).mock.calls.map((call) => String(call[0]))
    );
    expect(urls.length).toBeGreaterThanOrEqual(Object.keys(requirementsApi).length);
    expect(urls.filter((url) => /\/requirements\/[^/]+\/comment$/.test(url))).toEqual([]);
  });
});
