'use client';

import { useRef, useState } from 'react';
import {
  useAttachments,
  useDeleteAttachment,
  useUploadAttachment,
} from '../hooks/useAttachments';
import { attachmentsApi } from '@/lib/api/attachments.api';
import { useAuthStore } from '@/store/auth.store';
import { useCurrentOrgRole } from '@/features/organizations/hooks/useOrganizations';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { formatRelative } from '@/lib/utils';
import { Role, type AttachmentEntityType } from '@/types';

const MAX_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AttachmentsPanel({
  entityType,
  entityId,
  compact = false,
}: {
  entityType: AttachmentEntityType;
  entityId: string;
  compact?: boolean;
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const currentRole = useCurrentOrgRole();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { data: items, isLoading, isError, refetch } = useAttachments(
    entityType,
    entityId,
  );
  const uploadMutation = useUploadAttachment(entityType, entityId);
  const deleteMutation = useDeleteAttachment(entityType, entityId);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_BYTES) {
      toast.error({
        title: 'File too large',
        description: 'Attachments must be 5 MB or smaller.',
      });
      return;
    }

    try {
      await uploadMutation.mutateAsync(file);
      toast.success({ title: `Uploaded "${file.name}"` });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleDownload(id: string, filename: string) {
    setDownloadingId(id);
    try {
      const response = await attachmentsApi.downloadBlob(id);
      const blob = response.data;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDelete(id: string, filename: string) {
    try {
      await deleteMutation.mutateAsync(id);
      toast.success({ title: `Removed "${filename}"` });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  return (
    <section
      className={
        compact
          ? 'rounded-xl border border-neutral-100 bg-white p-4 shadow-xs space-y-3'
          : 'rounded-xl border border-neutral-200 bg-white p-6 shadow-xs space-y-4'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3
            className={
              compact
                ? 'text-xs font-semibold text-neutral-800'
                : 'text-base font-semibold text-neutral-900'
            }
          >
            Attachments ({items?.length ?? 0})
          </h3>
          {!compact && (
            <p className="mt-0.5 text-xs text-neutral-500">
              Supporting files, specs, images, or PDFs (max 5 MB per file)
            </p>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={handleFileSelect}
          accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.csv,.md,.json,.docx,.xlsx,.pptx"
        />
        <Button
          type="button"
          size={compact ? 'xs' : 'sm'}
          variant="secondary"
          loading={uploadMutation.isPending}
          onClick={() => inputRef.current?.click()}
        >
          Upload File
        </Button>
      </div>

      {isLoading && (
        <div className="space-y-2">
          <div className="h-10 animate-pulse rounded-lg bg-neutral-100" />
        </div>
      )}

      {!isLoading && isError && <ErrorState onRetry={refetch} />}

      {!isLoading && !isError && (!items || items.length === 0) && (
        <p className="text-xs text-neutral-500">
          No attachments uploaded yet.
        </p>
      )}

      {!isLoading && !isError && items && items.length > 0 && (
        <ul className="space-y-2">
          {items.map((att) => {
            const canDelete =
              currentRole === Role.ADMIN || att.uploadedBy === currentUserId;
            return (
              <li
                key={att.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-neutral-100 bg-neutral-50/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-neutral-900">
                    {att.originalName}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    {formatBytes(att.sizeBytes)} &middot; {formatRelative(att.createdAt)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingId === att.id}
                    onClick={() => handleDownload(att.id, att.originalName)}
                    className="cursor-pointer font-medium text-primary-600 hover:underline disabled:opacity-50"
                  >
                    {downloadingId === att.id ? 'Saving...' : 'Download'}
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      disabled={deleteMutation.isPending}
                      onClick={() => handleDelete(att.id, att.originalName)}
                      className="cursor-pointer font-medium text-danger-600 hover:underline disabled:opacity-50"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
