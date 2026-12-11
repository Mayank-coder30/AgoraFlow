import { EventEmitter2 } from '@nestjs/event-emitter';
import { AttachmentsService } from './attachments.service';
import { LocalStorageService } from '../../../infrastructure/storage/local-storage.service';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role } from '../../../shared/enums';

describe('AttachmentsService & LocalStorageService', () => {
  let attachmentsRepository: {
    create: jest.Mock;
    findByEntity: jest.Mock;
    findByIdAndOrg: jest.Mock;
    softDelete: jest.Mock;
  };
  let storageService: {
    upload: jest.Mock;
    download: jest.Mock;
    delete: jest.Mock;
  };
  let proposalsService: { findAccessibleForUser: jest.Mock };
  let tasksService: { findOne: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let service: AttachmentsService;

  beforeEach(() => {
    attachmentsRepository = {
      create: jest.fn(async (d) => ({
        id: 'att-1',
        createdAt: new Date(),
        ...d,
      })),
      findByEntity: jest.fn(async () => []),
      findByIdAndOrg: jest.fn(),
      softDelete: jest.fn(async () => undefined),
    };
    storageService = {
      upload: jest.fn(async (_buf, key) => key),
      download: jest.fn(async () => Buffer.from('hello')),
      delete: jest.fn(async () => undefined),
    };
    proposalsService = { findAccessibleForUser: jest.fn(async () => ({})) };
    tasksService = { findOne: jest.fn(async () => ({ id: 't1' })) };
    eventEmitter = { emit: jest.fn() };

    service = new AttachmentsService(
      attachmentsRepository as any,
      storageService as any,
      proposalsService as any,
      tasksService as any,
      eventEmitter as unknown as EventEmitter2,
    );
  });

  it('rejects unsupported executable/SVG file types and oversized files', async () => {
    await expect(
      service.upload('org-1', 'u1', Role.MEMBER, 'proposal', 'prop-1', {
        originalname: 'xss.svg',
        mimetype: 'image/svg+xml',
        size: 512,
        buffer: Buffer.from('<svg></svg>'),
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.ATTACHMENT_INVALID_TYPE,
      statusCode: 400,
    });

    await expect(
      service.upload('org-1', 'u1', Role.MEMBER, 'task', 'task-1', {
        originalname: 'big.pdf',
        mimetype: 'application/pdf',
        size: 6 * 1024 * 1024,
        buffer: Buffer.from('pdf'),
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.ATTACHMENT_TOO_LARGE,
      statusCode: 400,
    });
  });

  it('checks proposal visibility, stores file, persists metadata, and emits ATTACHMENT_UPLOADED', async () => {
    const saved = await service.upload(
      'org-1',
      'u1',
      Role.MEMBER,
      'proposal',
      'prop-1',
      {
        originalname: 'architecture-spec.pdf',
        mimetype: 'application/pdf',
        size: 1024,
        buffer: Buffer.from('%PDF-1.4'),
      },
    );

    expect(proposalsService.findAccessibleForUser).toHaveBeenCalledWith(
      'prop-1',
      'org-1',
      'u1',
      Role.MEMBER,
    );
    expect(storageService.upload).toHaveBeenCalledTimes(1);
    expect(saved.originalName).toBe('architecture-spec.pdf');
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.ATTACHMENT_UPLOADED,
      expect.objectContaining({
        organizationId: 'org-1',
        triggeredBy: 'u1',
      }),
    );
  });

  it('prevents non-admin non-uploader members from deleting attachments', async () => {
    attachmentsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'att-1',
      organizationId: 'org-1',
      entityType: 'task',
      entityId: 'task-1',
      uploadedBy: 'u-owner',
      originalName: 'notes.txt',
      storageKey: 'org-1/task/task-1/notes.txt',
    });

    await expect(
      service.remove('att-1', 'org-1', 'other-member', Role.MEMBER),
    ).rejects.toMatchObject({
      code: ErrorCodes.INSUFFICIENT_PERMISSION,
      statusCode: 403,
    });
  });

  it('rejects directory traversal storage keys in LocalStorageService', async () => {
    const localStorage = new LocalStorageService();
    await expect(
      localStorage.download('../../package.json'),
    ).rejects.toThrow('Invalid storage key path');
  });
});
