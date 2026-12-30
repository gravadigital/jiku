import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Clients from './page';

vi.mock('@/features/clients', () => ({
  ClientsScreen: (props: { filters: unknown; initialDialog: unknown }) => (
    <div data-testid="screen">{JSON.stringify(props)}</div>
  ),
}));

const renderPage = async (params: Record<string, string>) =>
  render(await Clients({ searchParams: Promise.resolve(params) }));

describe('Clients (list page)', () => {
  it('[CLI-03] passes the filters of the URL, sorting by «Activos primero (A-Z)» by default', async () => {
    await renderPage({ search: 'gra', status: 'activo' });
    const props = JSON.parse(screen.getByTestId('screen').textContent ?? '{}');
    expect(props.filters).toEqual({
      search: 'gra',
      status: 'activo',
      sort: 'status-name',
      page: 1,
      limit: 25,
    });
    expect(props.initialDialog).toBeNull();
  });

  it('[CLI-04] [LIS-04] reads the page and its size from the address; another size is 25', async () => {
    await renderPage({ page: '3', limit: '50' });
    expect(JSON.parse(screen.getByTestId('screen').textContent ?? '{}').filters).toMatchObject({
      page: 3,
      limit: 50,
    });
  });

  it('[CLI-06] [CLI-07] opens the actor dialog the URL asks for', async () => {
    await renderPage({ new: '1' });
    expect(JSON.parse(screen.getByTestId('screen').textContent ?? '{}').initialDialog).toBe('new');
  });

  it('[CLI-07] «edit» with an actor id opens «Editar actor» of it', async () => {
    await renderPage({ edit: '12' });
    expect(JSON.parse(screen.getByTestId('screen').textContent ?? '{}').initialDialog).toBe(12);
  });
});
