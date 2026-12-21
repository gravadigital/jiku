import { describe, it, expect, vi } from 'vitest';
import EditClient from './page';

const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock('next/navigation', () => ({ redirect: (url: string) => redirect(url) }));

describe('EditClient (old address)', () => {
  it('[CLI-07] opens «Editar actor» of that actor as a dialog over «Actores»', async () => {
    await expect(EditClient({ params: Promise.resolve({ id: '7' }) })).rejects.toThrow(
      'redirect /clients?edit=7'
    );
  });
});
