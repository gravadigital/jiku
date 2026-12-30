import { describe, it, expect, vi } from 'vitest';
import NewClient from './page';

const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock('next/navigation', () => ({ redirect: (url: string) => redirect(url) }));

describe('NewClient (old address)', () => {
  it('[CLI-06] opens «Nuevo actor» as a dialog over «Actores»', () => {
    expect(() => NewClient()).toThrow('redirect /clients?new=1');
  });
});
