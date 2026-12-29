'use server';
import { encodePart } from '@/lib/api-path';
import { apiClient } from '@/lib/axios';
import type {
  CreateObjectivePayload,
  Objective,
  ObjectiveFilters,
  UpdateObjectivePayload,
} from '../types/objective.types';

const cleanFilters = (filters: ObjectiveFilters): Record<string, string> => {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value && value !== 'all')
  ) as Record<string, string>;
};

export const getObjectives = async (filters: ObjectiveFilters = {}): Promise<Objective[]> => {
  const nonEmptyFilters = cleanFilters(filters);
  const queryParams = new URLSearchParams(nonEmptyFilters).toString();
  const response = await apiClient.get(`/objectives?${queryParams}`);
  return response.data;
};

export const getObjectivesCount = async (filters: ObjectiveFilters = {}): Promise<number> => {
  const nonEmptyFilters = cleanFilters(filters);
  const queryParams = new URLSearchParams(nonEmptyFilters).toString();
  const response = await apiClient.get(`/objectives?${queryParams}&count=true`);
  return response.data;
};

export const getObjectiveById = async (id: number): Promise<Objective> => {
  const response = await apiClient.get(`/objectives/${encodePart(id)}`);
  return response.data;
};

export const createObjective = async (payload: CreateObjectivePayload): Promise<Objective> => {
  const response = await apiClient.post('/objectives', payload);
  return response.data;
};

export const updateObjective = async (
  id: number,
  payload: UpdateObjectivePayload
): Promise<Objective> => {
  const response = await apiClient.patch(`/objectives/${encodePart(id)}`, payload);
  return response.data;
};

export const updateObjectiveState = async (id: number, state: string): Promise<void> => {
  await apiClient.patch(`/objectives/${encodePart(id)}`, { state });
};

export const deleteObjective = async (id: number): Promise<void> => {
  await apiClient.delete(`/objectives/${encodePart(id)}`);
};

const listingQuery = (filters: Record<string, string>): string =>
  new URLSearchParams(
    Object.entries(filters ?? {}).filter(([, value]) => typeof value === 'string' && value !== '')
  ).toString();

/** The counts per option of the tasks list, with its same filters (TAR-34, DEC-46). */
export const getObjectivesCounts = async (
  filters: Record<string, string>
): Promise<Record<string, Record<string, number>>> => {
  const response = await apiClient.get(`/objectives/counts?${listingQuery(filters)}`);
  return response.data;
};

/** How many tasks the filters give (TAR-19): the count of a quick filter (LIS-05). */
export const countObjectives = async (filters: Record<string, string>): Promise<number> => {
  const response = await apiClient.get(`/objectives?${listingQuery({ ...filters, count: 'true' })}`);
  return response.data;
};
