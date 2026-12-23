'use server';
import { encodePart } from '@/lib/api-path';
import { apiClient } from '@/lib/axios';
import type {
  CreateProjectPayload,
  Project,
  ProjectFilters,
  UpdateProjectPayload,
} from '../types/project.types';
import type { Attachment } from '@/features/attachments/types/attachment.types';

const cleanFilters = (filters: ProjectFilters): Record<string, string> => {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value && value !== 'all')
  ) as Record<string, string>;
};

export const getProjects = async (filters: ProjectFilters = {}): Promise<Project[]> => {
  const nonEmptyFilters = cleanFilters(filters);
  const queryParams = new URLSearchParams(nonEmptyFilters).toString();
  const response = await apiClient.get(`/projects?${queryParams}`);
  return response.data;
};

export const getProjectById = async (id: number): Promise<Project> => {
  const response = await apiClient.get(`/projects/${encodePart(id)}`);
  return response.data;
};

export const createProject = async (payload: CreateProjectPayload): Promise<Project> => {
  const response = await apiClient.post('/projects', payload);
  return response.data;
};

export const updateProject = async (
  id: number,
  payload: UpdateProjectPayload
): Promise<Project> => {
  const response = await apiClient.patch(`/projects/${encodePart(id)}`, payload);
  return response.data;
};

/**
 * Links already uploaded files to a project (ARC-15): `POST /api/projects/{id}/attachments`,
 * answers the new links. 400 `project_not_found` / `invalid_fields`, 403 `access_denied` /
 * `file_not_owned`.
 */
export const linkProjectAttachments = async (
  projectId: number,
  fileIds: number[]
): Promise<Attachment[]> => {
  const response = await apiClient.post(`/projects/${encodePart(projectId)}/attachments`, {
    fileIds,
  });
  return response.data;
};

export const deleteProject = async (id: number): Promise<void> => {
  await apiClient.delete(`/projects/${encodePart(id)}`);
};

export interface ProjectObjectiveSummary {
  project: {
    id: number;
    name: string;
    code: string;
    status: string;
    type: string;
  };
  objectives: any[];
  totalWorkedMinutes: number;
  monthWorkedMinutes: number;
}

export const getProjectsObjectivesSummary = async (): Promise<ProjectObjectiveSummary[]> => {
  const response = await apiClient.get('/projects/objectives-summary');
  return response.data;
};

const listingQuery = (filters: Record<string, string>): string =>
  new URLSearchParams(
    Object.entries(filters ?? {}).filter(([, value]) => typeof value === 'string' && value !== '')
  ).toString();

/** The counts per option of the projects list, with its same filters (PRY-18, DEC-46). */
export const getProjectsCounts = async (
  filters: Record<string, string>
): Promise<Record<string, Record<string, number>>> => {
  const response = await apiClient.get(`/projects/counts?${listingQuery(filters)}`);
  return response.data;
};

/** How many projects the filters give (PRY-03): the total of the list and of a quick filter. */
export const countProjects = async (filters: Record<string, string>): Promise<number> => {
  const response = await apiClient.get(`/projects?${listingQuery({ ...filters, count: 'true' })}`);
  return response.data;
};
