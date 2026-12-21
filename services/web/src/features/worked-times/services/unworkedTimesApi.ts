'use server';

import { encodePart } from '@/lib/api-path';
import { apiClient } from '@/lib/axios';
import { toResult, type ActionResult } from '../utils/actionResult';
import type {
  UnworkedTime,
  UnworkedTimeCreate,
  UnworkedTimeReason,
  UnworkedTimeReportDay,
  UnworkedTimeUpdate,
} from '../types/unworked-time.types';

export const getUnworkedTimesReasons = async (): Promise<UnworkedTimeReason[]> => {
  const response = await apiClient.get('/unworked-times/reasons');
  return response.data;
};

export const getUnworkedTimes = async (date: string, personId: number): Promise<UnworkedTime[]> => {
  const response = await apiClient.get(`/unworked-times?date=${encodePart(date)}&personId=${encodePart(personId)}`);
  return response.data;
};

export const createUnworkedTime = async (payload: UnworkedTimeCreate): Promise<UnworkedTime> => {
  const response = await apiClient.post('/unworked-times', payload);
  return response.data;
};

/** Edits the reason, the minutes and the note of an absence (AUS-11). */
export const updateUnworkedTime = async (
  id: number,
  payload: UnworkedTimeUpdate
): Promise<ActionResult<UnworkedTime>> =>
  toResult(async () => {
    const response = await apiClient.patch(`/unworked-times/${encodePart(id)}`, payload);
    return response.data;
  });

export const deleteUnworkedTime = async (id: number): Promise<void> => {
  await apiClient.delete(`/unworked-times/${encodePart(id)}`);
};

export const getUnworkedTimesReport = async (
  dateFrom: string,
  dateTo: string,
  personId: number
): Promise<UnworkedTimeReportDay[]> => {
  const response = await apiClient.get(
    `/unworked-times/report?dateFrom=${encodePart(dateFrom)}&dateTo=${encodePart(dateTo)}&personId=${encodePart(personId)}`
  );
  return response.data;
};
