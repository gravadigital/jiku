import { getAccessToken } from '@/lib/access-token';
import { auth } from '@/lib/auth';
import { TokenInfo } from '@/shared/types';

export async function decodedToken(): Promise<TokenInfo | null> {
  const session = await auth();
  if (!session) {
    return null;
  }
  return {
    user: session.user,
    // From the encrypted cookie, on the server: the session itself no longer carries it (ACC-17).
    accessToken: (await getAccessToken()) ?? undefined,
    expiresAt: new Date(session.expires).getTime(),
  } as TokenInfo;
}
