'use server';

import { encodePart } from '@/lib/api-path';
import { apiClient } from '@/lib/axios';
import { CLIENT_OPEN_REQUIREMENTS_LIMIT, OPEN_REQUIREMENT_STATES } from '../utils/clientList';
import type {
  Client,
  ClientFilters,
  CreateClientPayload,
  UpdateClientPayload,
} from '../types/client.types';
import type { Requirement } from '@/features/requirements/types/requirement.types';

const cleanFilters = (filters: ClientFilters): Record<string, string> => {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value && value !== 'all')
  ) as Record<string, string>;
};

export const getClients = async (filters: ClientFilters = {}): Promise<Client[]> => {
  const nonEmptyFilters = cleanFilters(filters);
  const queryParams = new URLSearchParams(nonEmptyFilters).toString();
  const response = await apiClient.get(`/clients${queryParams ? `?${queryParams}` : ''}`);
  return response.data || [];
};

export const getClientById = async (id: number): Promise<Client> => {
  const response = await apiClient.get(`/clients/${encodePart(id)}`);
  return response.data;
};

export const createClient = async (payload: CreateClientPayload): Promise<Client> => {
  const response = await apiClient.post('/clients', payload);
  return response.data;
};

export const updateClient = async (id: number, payload: UpdateClientPayload): Promise<Client> => {
  const response = await apiClient.patch(`/clients/${encodePart(id)}`, payload);
  return response.data;
};

/**
 * The open requirements of the projects of a client (CLI-14), with the `clientId` filter of the
 * requirements list (REQ-22): the first page and the total.
 */
export const getClientOpenRequirements = async (
  clientId: number
): Promise<{ items: Requirement[]; total: number }> => {
  const params = `clientId=${encodePart(clientId)}&state=${OPEN_REQUIREMENT_STATES}`;
  const [list, count] = await Promise.all([
    apiClient.get(`/requirements?${params}&limit=${CLIENT_OPEN_REQUIREMENTS_LIMIT}`),
    apiClient.get(`/requirements?${params}&count=true`),
  ]);
  return { items: list.data || [], total: Number(count.data) || 0 };
};
