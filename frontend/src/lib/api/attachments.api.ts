import { apiClient } from './client';
import { normalizeError } from './errors';
import type {
  ApiResponse,
  AttachmentEntityType,
  AttachmentRecord,
} from '@/types';

export const attachmentsApi = {
  list(entityType: AttachmentEntityType, entityId: string) {
    return apiClient
      .get<ApiResponse<AttachmentRecord[]>>('/attachments', {
        params: { entityType, entityId },
      })
      .catch(normalizeError);
  },

  upload(entityType: AttachmentEntityType, entityId: string, file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient
      .post<ApiResponse<AttachmentRecord>>('/attachments/upload', formData, {
        params: { entityType, entityId },
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .catch(normalizeError);
  },

  downloadBlob(attachmentId: string) {
    return apiClient
      .get<Blob>(`/attachments/${attachmentId}/download`, {
        responseType: 'blob',
      })
      .catch(normalizeError);
  },

  delete(attachmentId: string) {
    return apiClient
      .delete<ApiResponse<{ message: string }>>(`/attachments/${attachmentId}`)
      .catch(normalizeError);
  },
};
