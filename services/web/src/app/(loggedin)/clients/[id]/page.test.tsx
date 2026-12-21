import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as clientsApi from '@/features/clients/services/clientsApi';
import ClientDetailPage from './page';

const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
vi.mock('next/navigation', () => ({ notFound: () => notFound() }));
vi.mock('@/features/clients/services/clientsApi', () => ({ getClientById: vi.fn() }));
vi.mock('@/features/clients', () => ({ ClientDetail: () => <div>detalle</div> }));

const run = (id: string) => ClientDetailPage({ params: Promise.resolve({ id }) });

describe('ClientDetailPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('[CLI-E16] an actor that does not exist shows the page of an address that does not exist', async () => {
    vi.mocked(clientsApi.getClientById).mockRejectedValue({ code: 'client_not_found', status: 400 });
    await expect(run('999999')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('[CLI-E16] an address that is not an actor id is not found either, without asking the api', async () => {
    await expect(run('abc')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(clientsApi.getClientById).not.toHaveBeenCalled();
  });

  it('[CLI-14] an existing actor renders its detail', async () => {
    vi.mocked(clientsApi.getClientById).mockResolvedValue({ id: 3, name: 'EXO', projects: [] });
    const element = await run('3');
    expect(React.isValidElement(element)).toBe(true);
    expect(notFound).not.toHaveBeenCalled();
  });

  it('another failure of the api is not hidden as a 404', async () => {
    vi.mocked(clientsApi.getClientById).mockRejectedValue({ code: 'internal_error', status: 500 });
    await expect(run('3')).rejects.toEqual({ code: 'internal_error', status: 500 });
  });
});
