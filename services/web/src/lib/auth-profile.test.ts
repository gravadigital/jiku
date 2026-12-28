import { describe, expect, it, vi } from 'vitest';
import { buildProfile } from './auth-profile';

const OPTIONS = { issuer: 'https://idp.example', projectId: '42', accessToken: 'at' };
const ROLES = { 'urn:zitadel:iam:org:project:42:roles': { admin: {}, user: {} } };

describe('buildProfile', () => {
  it('[ACC-12] takes the name from the identity token claims', async () => {
    const fetchImpl = vi.fn();
    const profile = await buildProfile(
      { sub: 'u1', name: 'Ana Admin', ...ROLES },
      { ...OPTIONS, fetchImpl }
    );
    expect(profile).toEqual({ id: 'u1', name: 'Ana Admin', roles: ['admin', 'user'] });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('[ACC-12] falls back to the preferred username', async () => {
    const profile = await buildProfile({ sub: 'u1', preferred_username: 'ana' }, OPTIONS);
    expect(profile.name).toBe('ana');
  });

  it('[ACC-12] without a name in the token asks the provider userinfo with the access token', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ name: 'Uriel Usuario' }),
    });
    const profile = await buildProfile({ sub: 'u2' }, { ...OPTIONS, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith('https://idp.example/oidc/v1/userinfo', {
      headers: { Authorization: 'Bearer at' },
    });
    expect(profile.name).toBe('Uriel Usuario');
  });

  it('[ACC-12] without a name anywhere the name is empty and the sign-in goes on', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('down'));
    const profile = await buildProfile({ sub: 'u3' }, { ...OPTIONS, fetchImpl });
    expect(profile).toEqual({ id: 'u3', name: '', roles: [] });
  });
});
