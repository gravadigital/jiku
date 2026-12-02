// En v5 la ruta solo expone los handlers que arma NextAuth().
import { handlers } from '@/features/auth/config/nextauth.config';
import { withoutSessionRenewal } from '@/lib/session-renewal';

export const { POST } = handlers;
// The session read does not write the session cookie again: it could bring back a session
// «Cerrar sesión» just deleted (ACC-E10, #703).
export const GET = withoutSessionRenewal(handlers.GET);
