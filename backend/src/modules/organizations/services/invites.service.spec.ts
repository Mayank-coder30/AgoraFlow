import { EventEmitter2 } from '@nestjs/event-emitter';
import { InvitesService } from './invites.service';
import { ErrorCodes } from '../../../shared/errors';
import { Role } from '../../../shared/enums';

describe('InvitesService', () => {
  let invitesRepository: {
    findActiveByEmailAndOrg: jest.Mock;
    revokeExpiredByEmailAndOrg: jest.Mock;
    revokeActiveShareLinks: jest.Mock;
    create: jest.Mock;
    findValidByTokenHash: jest.Mock;
    findPendingByOrganization: jest.Mock;
  };
  let membershipsService: { getMembership: jest.Mock };
  let organizationsRepository: { findById: jest.Mock };
  let usersService: { findByEmail: jest.Mock; findById: jest.Mock; updateCurrentOrg: jest.Mock };
  let mailService: { sendInvitationEmail: jest.Mock };
  let subscriptionService: { getEntitlements: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: InvitesService;

  beforeEach(() => {
    invitesRepository = {
      findActiveByEmailAndOrg: jest.fn(),
      revokeExpiredByEmailAndOrg: jest.fn(),
      revokeActiveShareLinks: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'inv-1' }),
      findValidByTokenHash: jest.fn(),
      findPendingByOrganization: jest.fn(),
    };
    membershipsService = { getMembership: jest.fn() };
    organizationsRepository = { findById: jest.fn().mockResolvedValue({ name: 'Acme' }) };
    usersService = {
      findByEmail: jest.fn(),
      findById: jest.fn().mockResolvedValue({ firstName: 'Jane', lastName: 'Doe', currentOrganizationId: null }),
      updateCurrentOrg: jest.fn(),
    };
    mailService = { sendInvitationEmail: jest.fn().mockResolvedValue(undefined) };
    subscriptionService = {
      getEntitlements: jest.fn().mockResolvedValue({
        isActive: true,
        maxMembers: 5,
        usage: { members: 1 },
      }),
    };
    eventEmitter = { emit: jest.fn() };
    dataSource = { transaction: jest.fn() };

    service = new InvitesService(
      invitesRepository as any,
      membershipsService as any,
      organizationsRepository as any,
      usersService as any,
      mailService as any,
      subscriptionService as any,
      eventEmitter as unknown as EventEmitter2,
      dataSource as any,
    );
  });

  it('rejects creating invite for an existing member', async () => {
    usersService.findByEmail.mockResolvedValue({ id: 'u2' });
    membershipsService.getMembership.mockResolvedValue({ id: 'm2' });

    await expect(
      service.createInvite(
        { userId: 'u1', organizationId: 'org-1' },
        { email: 'u2@example.com', role: Role.MEMBER },
      ),
    ).rejects.toMatchObject({
      code: ErrorCodes.ALREADY_MEMBER,
      statusCode: 409,
    });
  });

  it('revokes expired invites before inserting a new email invite', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    invitesRepository.findActiveByEmailAndOrg.mockResolvedValue(null);

    const res = await service.createInvite(
      { userId: 'u1', organizationId: 'org-1' },
      { email: 'new@example.com', role: Role.MEMBER },
    );

    expect(invitesRepository.revokeExpiredByEmailAndOrg).toHaveBeenCalledWith(
      'new@example.com',
      'org-1',
    );
    expect(invitesRepository.create).toHaveBeenCalled();
    expect(res.emailSent).toBe(true);
  });

  it('revokes previous share links when generating a new share link', async () => {
    invitesRepository.create.mockResolvedValue({
      id: 'share-1',
      role: Role.MEMBER,
      maxUses: 25,
      usesCount: 0,
      expiresAt: new Date(Date.now() + 86400_000),
    });

    const link = await service.createShareLink(
      { userId: 'u1', organizationId: 'org-1' },
      { maxUses: 25, expiresInDays: 7 },
    );

    expect(invitesRepository.revokeActiveShareLinks).toHaveBeenCalledWith('org-1');
    expect(link.token).toHaveLength(64);
    expect(link.maxUses).toBe(25);
  });

  it('enforces plan member limits when accepting a shareable invite link', async () => {
    invitesRepository.findValidByTokenHash.mockResolvedValue({
      id: 'inv-1',
      organizationId: 'org-1',
      email: null,
      role: Role.MEMBER,
    });
    subscriptionService.getEntitlements.mockResolvedValue({
      isActive: true,
      maxMembers: 5,
      usage: { members: 5 },
    });

    await expect(
      service.acceptInvite('u2', 'u2@example.com', { token: 'raw' }),
    ).rejects.toMatchObject({
      code: ErrorCodes.PLAN_LIMIT_EXCEEDED,
      statusCode: 403,
    });
  });

  it('fails cleanly with 409 when atomic invite slot update finds 0 available slots', async () => {
    invitesRepository.findValidByTokenHash.mockResolvedValue({
      id: 'inv-1',
      organizationId: 'org-1',
      email: null,
      role: Role.MEMBER,
    });
    dataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest.fn().mockResolvedValue(null),
        query: jest.fn().mockResolvedValue([[]]),
      };
      return cb(manager);
    });

    await expect(
      service.acceptInvite('u2', 'u2@example.com', { token: 'raw' }),
    ).rejects.toMatchObject({
      code: ErrorCodes.INVITE_LIMIT_REACHED,
      statusCode: 409,
    });
  });

  it('reports emailSent=false when SMTP is unconfigured (preview mode)', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    invitesRepository.findActiveByEmailAndOrg.mockResolvedValue(null);
    mailService.sendInvitationEmail.mockResolvedValue(false);

    const res = await service.createInvite(
      { userId: 'u1', organizationId: 'org-1' },
      { email: 'new@example.com', role: Role.MEMBER },
    );

    expect(invitesRepository.create).toHaveBeenCalled();
    expect(res.emailSent).toBe(false);
  });

  it('reports emailSent=false without failing invite creation when SMTP throws', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    invitesRepository.findActiveByEmailAndOrg.mockResolvedValue(null);
    mailService.sendInvitationEmail.mockRejectedValue(new Error('Invalid login'));

    const res = await service.createInvite(
      { userId: 'u1', organizationId: 'org-1' },
      { email: 'new@example.com', role: Role.MEMBER },
    );

    expect(invitesRepository.create).toHaveBeenCalled();
    expect(res.emailSent).toBe(false);
  });
});
