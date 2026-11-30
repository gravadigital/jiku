import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/axios';
import { presentInApi } from './authApi';

const TOKEN = 'eyJhbGciOiJSUzI1NiJ9.person-access-token.signature';

vi.mock('@/lib/access-token', () => ({ getAccessToken: vi.fn(() => Promise.resolve(TOKEN)) }));
vi.mock('@/lib/axios', () => ({ apiClient: { post: vi.fn(() => Promise.resolve({})) } }));

describe('presentInApi', () => {
  const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('LOG_ACCESS_TOKEN', 'true');
    for (const method of methods) vi.spyOn(console, method).mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('[633-AC-01] never writes the access token to the logs, whatever the environment says', async () => {
    await presentInApi();

    expect(apiClient.post).toHaveBeenCalledWith('/auth/present', {});
    for (const method of methods) {
      const written = vi.mocked(console[method]).mock.calls.flat().map(String).join('\n');
      expect(written).not.toContain(TOKEN);
    }
  });
});
