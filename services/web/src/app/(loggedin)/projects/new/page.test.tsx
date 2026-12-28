import { describe, it, expect, vi } from 'vitest';
import NewProject from './page';

vi.mock('@/features/projects/components/ProjectForm', () => ({ ProjectForm: () => null }));

describe('NewProject page', () => {
  it('[PRY-06] renders the project form in create mode', async () => {
    const element = await NewProject({ searchParams: Promise.resolve({}) });
    expect(element.props).toEqual({ mode: 'create', initialClientId: null });
  });

  it('[CLI-14] passes the client of «Nuevo proyecto» from the actor detail', async () => {
    const element = await NewProject({ searchParams: Promise.resolve({ clientId: '4' }) });
    expect(element.props).toEqual({ mode: 'create', initialClientId: 4 });
  });

  it('ignores a client that is not an id', async () => {
    const element = await NewProject({ searchParams: Promise.resolve({ clientId: 'x' }) });
    expect(element.props.initialClientId).toBeNull();
  });
});
