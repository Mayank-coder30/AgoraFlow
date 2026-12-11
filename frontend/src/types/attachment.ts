export type AttachmentEntityType = 'proposal' | 'task';

export interface AttachmentRecord {
  id: string;
  organizationId: string;
  entityType: AttachmentEntityType;
  entityId: string;
  uploadedBy: string;
  uploader?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  createdAt: string;
}
