'use server';
import { apiClient } from '@/lib/axios';

export const presentInApi = async (): Promise<void> => {
  try {
    await apiClient.post('/auth/present', {});
  } catch (error) {
    console.warn('Failed to present in API, but continuing:', error);
  }
};
