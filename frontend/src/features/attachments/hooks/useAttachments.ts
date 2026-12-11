'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { attachmentsApi } from '@/lib/api/attachments.api';
import { useOrgWorkspaceContext } from '@/features/organizations/hooks/useOrgWorkspaceContext';
import type { AttachmentEntityType } from '@/types';

export const attachmentKeys = {
  all: ['attachments'] as const,
  entity: (entityType: AttachmentEntityType, entityId: string) =>
    ['attachments', entityType, entityId] as const,
};

export function useAttachments(
  entityType: AttachmentEntityType,
  entityId: string,
) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: attachmentKeys.entity(entityType, entityId),
    queryFn: () =>
      attachmentsApi.list(entityType, entityId).then((r) => r.data.data!),
    enabled: Boolean(entityId) && hasValidOrgContext,
  });
}

export function useUploadAttachment(
  entityType: AttachmentEntityType,
  entityId: string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File) => attachmentsApi.upload(entityType, entityId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: attachmentKeys.entity(entityType, entityId),
      });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useDeleteAttachment(
  entityType: AttachmentEntityType,
  entityId: string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (attachmentId: string) => attachmentsApi.delete(attachmentId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: attachmentKeys.entity(entityType, entityId),
      });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}
