import type { InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { apiClient } from './axios';

// What the browser would still have if a session carried the token (the code before #630).
vi.mock('next-auth/react', () => ({
  getSession: async () => ({
    user: { id: 'u1', roles: ['external-user'] },
    accessToken: 'leaked-token',
  }),
}));

describe('browser api client', () => {
  it('[ACC-17] a request from the browser to its proxy carries no access token', async () => {
    let sent: InternalAxiosRequestConfig | undefined;
    await apiClient.get('/api/opus/projects', {
      adapter: async (config) => {
        sent = config;
        return { data: [], status: 200, statusText: 'OK', headers: {}, config };
      },
    });

    expect(sent?.headers.Authorization).toBeUndefined();
    expect(JSON.stringify(sent?.headers)).not.toContain('leaked-token');
  });
});
