import { EventEmitter2 } from '@nestjs/event-emitter';
import { MembershipsService } from './memberships.service';
import { ErrorCodes } from '../../../shared/errors';
import { EventType, Role } from '../../../shared/enums';

describe('MembershipsService', () => {
  let membershipsRepository: {
    findByUserAndOrg: jest.Mock;
    findByOrgId: jest.Mock;
    findByIdAndOrg: jest.Mock;
    countAdmins: jest.Mock;
    updateRole: jest.Mock;
    deleteByIdAndOrg: jest.Mock;
    findByUserId: jest.Mock;
  };
  let subgroupsRepository: { findMemberSubgroupsByOrg: jest.Mock };
  let usersService: { findById: jest.Mock; updateCurrentOrg: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let service: MembershipsService;

  beforeEach(() => {
    membershipsRepository = {
      findByUserAndOrg: jest.fn(),
      findByOrgId: jest.fn(),
      findByIdAndOrg: jest.fn(),
      countAdmins: jest.fn(),
      updateRole: jest.fn(),
      deleteByIdAndOrg: jest.fn(),
      findByUserId: jest.fn(),
    };
    subgroupsRepository = { findMemberSubgroupsByOrg: jest.fn() };
    usersService = { findById: jest.fn(), updateCurrentOrg: jest.fn() };
    eventEmitter = { emit: jest.fn() };

    service = new MembershipsService(
      membershipsRepository as any,
      subgroupsRepository as any,
      usersService as any,
      eventEmitter as unknown as EventEmitter2,
    );
  });

  it('lists org members with assigned subgroups', async () => {
    membershipsRepository.findByOrgId.mockResolvedValue([
      { id: 'm1', userId: 'u1', organizationId: 'org-1', role: Role.ADMIN },
    ]);
    subgroupsRepository.findMemberSubgroupsByOrg.mockResolvedValue([
      { membershipId: 'm1', subgroup: { id: 'sg1', name: 'Engineering' } },
    ]);

    const result = await service.listOrgMembers('org-1');

    expect(result[0].subgroups).toEqual([{ id: 'sg1', name: 'Engineering' }]);
  });

  it('prevents demoting the last remaining admin', async () => {
    membershipsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'm1',
      userId: 'u1',
      organizationId: 'org-1',
      role: Role.ADMIN,
    });
    membershipsRepository.countAdmins.mockResolvedValue(1);

    await expect(
      service.updateMemberRole('org-1', 'm1', 'u1', Role.MEMBER),
    ).rejects.toMatchObject({
      code: ErrorCodes.LAST_ADMIN_CANNOT_BE_MODIFIED,
      statusCode: 409,
    });
    expect(membershipsRepository.updateRole).not.toHaveBeenCalled();
  });

  it('updates role and emits MEMBER_ROLE_UPDATED when another admin exists', async () => {
    membershipsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'm2',
      userId: 'u2',
      organizationId: 'org-1',
      role: Role.ADMIN,
    });
    membershipsRepository.countAdmins.mockResolvedValue(2);

    const res = await service.updateMemberRole('org-1', 'm2', 'u1', Role.MEMBER);

    expect(res.role).toBe(Role.MEMBER);
    expect(membershipsRepository.updateRole).toHaveBeenCalledWith(
      'm2',
      'org-1',
      Role.MEMBER,
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.MEMBER_ROLE_UPDATED,
      expect.objectContaining({
        organizationId: 'org-1',
        payload: expect.objectContaining({ userId: 'u2', role: Role.MEMBER }),
      }),
    );
  });

  it('forbids non-admin from removing another member', async () => {
    membershipsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'm2',
      userId: 'u2',
      organizationId: 'org-1',
      role: Role.MEMBER,
    });

    await expect(
      service.removeMember('org-1', 'm2', 'u1', Role.MEMBER),
    ).rejects.toMatchObject({
      code: ErrorCodes.INSUFFICIENT_PERMISSION,
      statusCode: 403,
    });
  });

  it('removes member, switches active org if needed, and emits MEMBER_REMOVED', async () => {
    membershipsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'm2',
      userId: 'u2',
      organizationId: 'org-1',
      role: Role.MEMBER,
    });
    usersService.findById.mockResolvedValue({
      id: 'u2',
      currentOrganizationId: 'org-1',
    });
    membershipsRepository.findByUserId.mockResolvedValue([
      { organizationId: 'org-2' },
    ]);

    await service.removeMember('org-1', 'm2', 'u1', Role.ADMIN);

    expect(membershipsRepository.deleteByIdAndOrg).toHaveBeenCalledWith('m2', 'org-1');
    expect(usersService.updateCurrentOrg).toHaveBeenCalledWith('u2', 'org-2');
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.MEMBER_REMOVED,
      expect.objectContaining({
        organizationId: 'org-1',
        payload: expect.objectContaining({ userId: 'u2' }),
      }),
    );
  });
});
