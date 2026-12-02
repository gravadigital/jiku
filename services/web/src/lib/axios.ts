import axios, { AxiosError, type AxiosResponse } from 'axios';
import { getAccessToken } from './access-token';
import { hasDotSegment } from './api-path';

export interface ApiErrorResponse {
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
}

export interface ApiError {
  code: string;
  message: string;
  status: number;
  /** Datos del error de dominio (`holder`, `expiresAt`, `currentVersion`…). Solo si la api los manda. */
  details?: Record<string, unknown>;
}

// Este cliente es de SERVIDOR: el interceptor de abajo llama a `auth()`, que solo corre
// ahí. Por eso la URL puede leerse de `API_URL` en runtime, sin embeberse en el bundle.
const apiUrl = process.env.API_URL ?? '';
const baseURL = `${apiUrl.replace(/\/$/, '')}/api`;

export const apiClient = axios.create({ baseURL });

apiClient.interceptors.request.use(async (config) => {
  // The Server Actions put values the browser sends into the URL, encoded with `encodePart`.
  // Should one slip through, a dot segment or a `#` would take the request, with the person's
  // token, to another api route: it never leaves, as a 404.
  if (config.url && (hasDotSegment(config.url) || config.url.includes('#'))) {
    throw new AxiosError('Not found', AxiosError.ERR_BAD_REQUEST, config, undefined, {
      status: 404,
      data: { code: 'not_found', message: 'Not found' },
    } as AxiosResponse);
  }

  try {
    const accessToken = await getAccessToken();

    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    } else {
      console.warn('No access token available for request:', config.url);
    }
  } catch (error) {
    console.error('Error getting auth session:', error);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorResponse>) => {
    const apiError: ApiError = {
      code: error.response?.data?.code ?? 'internal_error',
      message: error.response?.data?.message ?? 'Internal error',
      status: error.response?.status ?? 500,
    };

    const details = error.response?.data?.details;
    if (details && typeof details === 'object') {
      apiError.details = details;
    }

    if (error.response?.status === 401) {
      console.error('Unauthorized request detected - token may be expired');
      if (typeof window !== 'undefined') {
        window.location.href = '/login';
      }
    }

    return Promise.reject(apiError);
  }
);
