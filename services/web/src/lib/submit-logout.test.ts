import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOGOUT_PATH, submitLogout } from './submit-logout';

describe('submitLogout', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('[ACC-13] posts a form to the logout route of the frontend, as a full navigation', () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});

    submitLogout();

    const form = document.querySelector('form');
    expect(form?.method).toBe('post');
    expect(new URL(form?.action ?? '').pathname).toBe(LOGOUT_PATH);
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
