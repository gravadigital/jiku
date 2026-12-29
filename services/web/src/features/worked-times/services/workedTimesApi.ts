'use server';

import { encodePart } from '@/lib/api-path';
import { apiClient } from '@/lib/axios';
import { toResult, type ActionResult } from '../utils/actionResult';
import type {
  CreateWorkedTimePayload,
  PersonObjective,
  PersonRequirement,
  ReportByPerson,
  ReportByProject,
  UpdateWorkedTimePayload,
  WorkedTimeEntry,
} from '../types/worked-time.types';

export const getWorkedTimes = async (
  date: string,
  personId: number
): Promise<WorkedTimeEntry[]> => {
  const response = await apiClient.get(`/worked-times?date=${encodePart(date)}&personId=${encodePart(personId)}`);
  return response.data;
};

export const getWorkedTimesMultipleDates = async (
  dates: string[],
  personId: number
): Promise<WorkedTimeEntry[]> => {
  const results = await Promise.all(
    dates.map((date) => apiClient.get(`/worked-times?date=${encodePart(date)}&personId=${encodePart(personId)}`))
  );
  return results.flatMap((r) => r.data);
};

export const getPersonObjectives = async (personId: number): Promise<PersonObjective[]> => {
  const response = await apiClient.get(`/worked-times/person-objectives?personId=${encodePart(personId)}`);
  return response.data;
};

export const getPersonRequirements = async (personId: number): Promise<PersonRequirement[]> => {
  const response = await apiClient.get(`/worked-times/person-requirements?personId=${encodePart(personId)}`);
  return response.data;
};

export const createWorkedTime = async (
  payload: CreateWorkedTimePayload
): Promise<WorkedTimeEntry> => {
  const response = await apiClient.post('/worked-times', payload);
  return response.data;
};

/** Edits the destination, the minutes and the note of a worked time (HOR-22). */
export const updateWorkedTime = async (
  id: number,
  payload: UpdateWorkedTimePayload
): Promise<ActionResult<WorkedTimeEntry>> =>
  toResult(async () => {
    const response = await apiClient.patch(`/worked-times/${encodePart(id)}`, payload);
    return response.data;
  });

export const deleteWorkedTime = async (id: number): Promise<void> => {
  await apiClient.delete(`/worked-times/${encodePart(id)}`);
};

export const getReportByPerson = async (
  dateFrom: string,
  dateTo: string
): Promise<ReportByPerson[]> => {
  const response = await apiClient.get(
    `/worked-times/report/by-person?dateFrom=${encodePart(dateFrom)}&dateTo=${encodePart(dateTo)}`
  );
  return response.data;
};

export const getReportByProject = async (
  dateFrom: string,
  dateTo: string
): Promise<ReportByProject[]> => {
  const response = await apiClient.get(
    `/worked-times/report/by-project?dateFrom=${encodePart(dateFrom)}&dateTo=${encodePart(dateTo)}`
  );
  return response.data;
};
