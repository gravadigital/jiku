import { redirect } from 'next/navigation';
import { describe, it, expect, vi } from 'vitest';
import Home from './page';

vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

describe('home (app/page.tsx)', () => {
  it('[134-AC-01] «/» takes the person to Proyectos', () => {
    Home();
    expect(redirect).toHaveBeenCalledWith('/projects');
  });
});
