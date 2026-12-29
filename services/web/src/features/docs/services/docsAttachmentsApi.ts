'use server';
import { encodePart } from '@/lib/api-path';
import { apiClient } from '@/lib/axios';
import { toResult } from '../utils/docsResult';
import type {
  DocsAttachmentConfirm,
  DocsAttachmentUpload,
  DocsIdResult,
  DocsResult,
  RequestAttachmentUploadPayload,
} from '../types/docs.types';

// La `uploadUrl` prefirmada nunca se loguea (REQ-016 §Seguridad).
export const requestAttachmentUpload = async (
  payload: RequestAttachmentUploadPayload
): Promise<DocsResult<DocsAttachmentUpload>> =>
  toResult(async () => {
    const response = await apiClient.post('/docs/attachments', payload);
    return response.data;
  });

export const confirmAttachment = async (id: string): Promise<DocsResult<DocsAttachmentConfirm>> =>
  toResult(async () => {
    const response = await apiClient.post(`/docs/attachments/${encodePart(id)}/confirm`);
    return response.data;
  });

/** Removes an attachment from its document (DOC-26): the module decides whether the person may. */
export const deleteAttachment = async (id: string): Promise<DocsResult<DocsIdResult>> =>
  toResult(async () => {
    const response = await apiClient.delete(`/docs/attachments/${encodePart(id)}`);
    return response.data;
  });
