/**
 * The person of a sign-in, from the claims of the identity token (ACC-12): their id, their roles
 * in the project and their name. When the token carries no name, it is asked to the provider's
 * userinfo with the access token, as the client portal does. Without a name anywhere it is
 * empty, and the shell shows no identity.
 */
export interface AuthProfile {
  id: string;
  name: string;
  roles: string[];
}

type Claims = Record<string, unknown> & { sub?: string; name?: string; preferred_username?: string };

export interface BuildProfileOptions {
  readonly issuer: string;
  readonly projectId: string;
  readonly accessToken?: string;
  readonly fetchImpl?: typeof fetch;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export async function buildProfile(claims: Claims, options: BuildProfileOptions): Promise<AuthProfile> {
  const rolesClaim = claims[`urn:zitadel:iam:org:project:${options.projectId}:roles`];
  const roles = Object.keys((rolesClaim as Record<string, unknown> | undefined) ?? {});
  let name = text(claims.name) || text(claims.preferred_username);

  if (!name && options.accessToken && options.issuer) {
    try {
      const response = await (options.fetchImpl ?? fetch)(`${options.issuer}/oidc/v1/userinfo`, {
        headers: { Authorization: `Bearer ${options.accessToken}` },
      });
      if (response.ok) {
        const userinfo = (await response.json()) as Claims;
        name = text(userinfo.name) || text(userinfo.preferred_username);
      }
    } catch {
      // Without the userinfo the person signs in all the same, without a name.
    }
  }

  return { id: text(claims.sub), name, roles };
}
