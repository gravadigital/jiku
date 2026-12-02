import { describe, it, expect, vi } from 'vitest';
import { apiPathSegment, hasDotSegment } from './api-path';

vi.mock('./auth', () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock('./access-token', () => ({ getAccessToken: vi.fn(() => Promise.resolve('token-123')) }));

describe('api path segments', () => {
  it('[634-AC-01] encodes "/", "?" and "#" inside the segment', () => {
    expect(apiPathSegment('../persons?x=1#y')).toBe('..%2Fpersons%3Fx%3D1%23y');
    expect(apiPathSegment('42')).toBe('42');
  });

  it('[634-AC-01] refuses ".", ".." and an empty value', () => {
    expect(apiPathSegment('.')).toBeNull();
    expect(apiPathSegment('..')).toBeNull();
    expect(apiPathSegment('')).toBeNull();
  });

  it('[634-AC-01] finds a dot segment, raw or percent-encoded, only in the path', () => {
    expect(hasDotSegment('/projects/../persons')).toBe(true);
    expect(hasDotSegment('/projects/%2E%2e/persons')).toBe(true);
    expect(hasDotSegment('/projects/.')).toBe(true);
    expect(hasDotSegment('/projects/42')).toBe(false);
    expect(hasDotSegment('/projects/a..b')).toBe(false);
    expect(hasDotSegment('/worked-times?date=../x')).toBe(false);
  });

  it('[634-AC-01] reads "\\" as a separator and ignores tabs and newlines, as the URL parser does', () => {
    expect(hasDotSegment('/requirements/..\\clients/x')).toBe(true);
    expect(hasDotSegment('/requirements/.\t./x')).toBe(true);
    expect(hasDotSegment('/requirements/.\n.')).toBe(true);
    expect(hasDotSegment('/requirements/\r.')).toBe(true);
    expect(hasDotSegment('/requirements/a\\b')).toBe(false);
  });
});

describe('server api client', () => {
  it('[634-AC-01] a Server Action path with a dot segment never reaches the api', async () => {
    const { apiClient } = await import('./axios');
    const adapter = vi.fn();

    for (const path of [
      '/projects/../persons',
      '/projects/..\\persons',
      '/projects/.\t./x',
      '/objectives/5#/comment/7',
    ]) {
      await expect(apiClient.get(path, { adapter })).rejects.toEqual({
        code: 'not_found',
        message: 'Not found',
        status: 404,
      });
    }
    expect(adapter).not.toHaveBeenCalled();
  });

  it('[634-AC-01] a normal path still goes out with the token', async () => {
    const { apiClient } = await import('./axios');
    const adapter = vi.fn(async (config) => ({
      data: {},
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }));

    await apiClient.get('/projects/42', { adapter });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(adapter.mock.calls[0][0].headers.Authorization).toBe('Bearer token-123');
  });
});
