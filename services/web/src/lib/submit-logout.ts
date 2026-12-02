/**
 * «Cerrar sesión» from the browser: a POST of a form to this frontend's `/api/logout`, a full
 * navigation, so the page it answers can send the end session to the identity provider
 * (ACC-13). Not `signOut` of next-auth, which deletes only the application's session.
 */
export const LOGOUT_PATH = '/api/logout';

export function submitLogout(doc: Document = document) {
  const form = doc.createElement('form');
  form.method = 'post';
  form.action = LOGOUT_PATH;
  form.style.display = 'none';
  doc.body.appendChild(form);
  form.submit();
}
