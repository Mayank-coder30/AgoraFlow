import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'crypto';
import * as path from 'path';
import { AttachmentsRepository } from '../repositories/attachments.repository';
import { Attachment } from '../entities/attachment.entity';
import { ProposalsService } from '../../proposals/services/proposals.service';
import { TasksService } from '../../tasks/services/tasks.service';
import { IStorageService, STORAGE_SERVICE } from '../../../infrastructure/storage';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export interface UploadedFilePayload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    private readonly attachmentsRepository: AttachmentsRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
    @Inject(forwardRef(() => ProposalsService))
    private readonly proposalsService: ProposalsService,
    @Inject(forwardRef(() => TasksService))
    private readonly tasksService: TasksService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private async assertEntityAccess(
    entityType: 'proposal' | 'task',
    entityId: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<void> {
    if (entityType === 'proposal') {
      await this.proposalsService.findAccessibleForUser(
        entityId,
        organizationId,
        userId,
        role,
      );
      return;
    }

    await this.tasksService.findOne(entityId, organizationId);
  }

  private sanitizeFilename(rawName: string): string {
    const base = path.basename(rawName || 'attachment').replace(/[^\w.\-() ]+/g, '_');
    return base.slice(0, 180) || 'attachment';
  }

  async upload(
    organizationId: string,
    userId: string,
    role: string,
    entityType: 'proposal' | 'task',
    entityId: string,
    file: UploadedFilePayload | undefined,
  ): Promise<Attachment> {
    if (!file || !file.buffer?.length) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        'No file uploaded',
        400,
      );
    }

    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      throw new AppError(
        ErrorCodes.ATTACHMENT_TOO_LARGE,
        'File exceeds the maximum allowed size of 5 MB',
        400,
      );
    }

    const mimeType = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType)) {
      throw new AppError(
        ErrorCodes.ATTACHMENT_INVALID_TYPE,
        `File type "${mimeType || 'unknown'}" is not supported`,
        400,
      );
    }

    await this.assertEntityAccess(
      entityType,
      entityId,
      organizationId,
      userId,
      role,
    );

    const safeName = this.sanitizeFilename(file.originalname);
    const ext = path.extname(safeName).slice(0, 16);
    const storageKey = `${organizationId}/${entityType}/${entityId}/${randomUUID()}${ext}`;

    await this.storageService.upload(file.buffer, storageKey);

    try {
      const saved = await this.attachmentsRepository.create({
        organizationId,
        entityType,
        entityId,
        uploadedBy: userId,
        originalName: safeName,
        mimeType,
        sizeBytes: file.size,
        storageKey,
      });

      this.logger.log(
        `Attachment uploaded: ${saved.id} (${entityType}:${entityId}) in org ${organizationId}`,
      );

      this.eventEmitter.emit(EventType.ATTACHMENT_UPLOADED, {
        type: EventType.ATTACHMENT_UPLOADED,
        payload: {
          entityId: saved.id,
          parentType: entityType,
          parentId: entityId,
          originalName: safeName,
          sizeBytes: file.size,
        },
        occurredAt: new Date(),
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);

      return saved;
    } catch (err) {
      await this.storageService.delete(storageKey).catch(() => undefined);
      throw err;
    }
  }

  async list(
    organizationId: string,
    userId: string,
    role: string,
    entityType: 'proposal' | 'task',
    entityId: string,
  ): Promise<Attachment[]> {
    await this.assertEntityAccess(
      entityType,
      entityId,
      organizationId,
      userId,
      role,
    );
    return this.attachmentsRepository.findByEntity(
      organizationId,
      entityType,
      entityId,
    );
  }

  async download(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<{ attachment: Attachment; buffer: Buffer }> {
    const attachment = await this.attachmentsRepository.findByIdAndOrg(
      id,
      organizationId,
    );
    if (!attachment) {
      throw new AppError(
        ErrorCodes.ATTACHMENT_NOT_FOUND,
        'Attachment not found',
        404,
      );
    }

    await this.assertEntityAccess(
      attachment.entityType,
      attachment.entityId,
      organizationId,
      userId,
      role,
    );

    const buffer = await this.storageService.download(attachment.storageKey);
    return { attachment, buffer };
  }

  async remove(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<void> {
    const attachment = await this.attachmentsRepository.findByIdAndOrg(
      id,
      organizationId,
    );
    if (!attachment) {
      throw new AppError(
        ErrorCodes.ATTACHMENT_NOT_FOUND,
        'Attachment not found',
        404,
      );
    }

    await this.assertEntityAccess(
      attachment.entityType,
      attachment.entityId,
      organizationId,
      userId,
      role,
    );

    if (role !== Role.ADMIN && attachment.uploadedBy !== userId) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'Only admins or the uploader can delete this attachment',
        403,
      );
    }

    await this.attachmentsRepository.softDelete(id);
    await this.storageService.delete(attachment.storageKey).catch(() => undefined);

    this.eventEmitter.emit(EventType.ATTACHMENT_DELETED, {
      type: EventType.ATTACHMENT_DELETED,
      payload: {
        entityId: id,
        parentType: attachment.entityType,
        parentId: attachment.entityId,
        originalName: attachment.originalName,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);
  }
}
