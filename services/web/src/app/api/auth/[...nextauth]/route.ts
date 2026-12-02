import { handlers } from '@/lib/auth';
import { withoutSessionRenewal } from '@/lib/session-renewal';

export const { POST } = handlers;
// The session read does not write the session cookie again: it could bring back a session
// «Cerrar sesión» just deleted (ACC-E10, #701).
export const GET = withoutSessionRenewal(handlers.GET);
