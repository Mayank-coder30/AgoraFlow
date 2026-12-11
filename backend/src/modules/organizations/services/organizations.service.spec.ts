import { EventEmitter2 } from '@nestjs/event-emitter';
import { OrganizationsService } from './organizations.service';
import { ErrorCodes } from '../../../shared/errors';
import { EventType, Role } from '../../../shared/enums';

describe('OrganizationsService', () => {
  let organizationsRepository: {
    findById: jest.Mock;
    slugExists: jest.Mock;
    updateSettings: jest.Mock;
  };
  let membershipsService: {
    getMembership: jest.Mock;
    listUserMemberships: jest.Mock;
  };
  let usersService: {
    updateCurrentOrg: jest.Mock;
    findById: jest.Mock;
  };
  let eventEmitter: { emit: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: OrganizationsService;

  beforeEach(() => {
    organizationsRepository = {
      findById: jest.fn(),
      slugExists: jest.fn().mockResolvedValue(false),
      updateSettings: jest.fn(),
    };
    membershipsService = {
      getMembership: jest.fn(),
      listUserMemberships: jest.fn(),
    };
    usersService = {
      updateCurrentOrg: jest.fn(),
      findById: jest.fn().mockResolvedValue({ id: 'u1', email: 'a@b.com' }),
    };
    eventEmitter = { emit: jest.fn() };
    dataSource = {
      transaction: jest.fn(async (cb) => {
        const manager = {
          create: jest.fn((_entity, data) => ({ id: 'org-1', ...data })),
          save: jest.fn(async (obj) => obj),
        };
        return cb(manager);
      }),
    };

    service = new OrganizationsService(
      organizationsRepository as any,
      membershipsService as any,
      usersService as any,
      eventEmitter as unknown as EventEmitter2,
      dataSource as any,
    );
  });

  it('creates organization and admin membership inside a transaction and emits after commit', async () => {
    const org = await service.createOrganization('u1', { name: 'Acme Corp' });

    expect(org.slug).toBe('acme-corp');
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(usersService.updateCurrentOrg).toHaveBeenCalledWith('u1', 'org-1');
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.ORGANIZATION_CREATED,
      expect.objectContaining({
        organizationId: 'org-1',
        triggeredBy: 'u1',
      }),
    );
  });

  it('updates organization settings and emits ORGANIZATION_UPDATED', async () => {
    organizationsRepository.findById
      .mockResolvedValueOnce({ id: 'org-1', name: 'Old Name' })
      .mockResolvedValueOnce({
        id: 'org-1',
        name: 'New Name',
        restrictVotingToSubgroup: true,
        defaultQuorumPercentage: 40,
        defaultApprovalThreshold: 60,
      });

    const updated = await service.updateSettings('org-1', 'u1', {
      name: ' New Name ',
      restrictVotingToSubgroup: true,
      defaultQuorumPercentage: 40,
      defaultApprovalThreshold: 60,
    });

    expect(organizationsRepository.updateSettings).toHaveBeenCalledWith('org-1', {
      name: 'New Name',
      restrictVotingToSubgroup: true,
      defaultQuorumPercentage: 40,
      defaultApprovalThreshold: 60,
    });
    expect(updated.name).toBe('New Name');
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.ORGANIZATION_UPDATED,
      expect.objectContaining({ organizationId: 'org-1' }),
    );
  });

  it('rejects switching to an organization the user does not belong to', async () => {
    membershipsService.getMembership.mockResolvedValue(null);

    await expect(service.switchOrganization('u1', 'org-2')).rejects.toMatchObject({
      code: ErrorCodes.NOT_A_MEMBER,
      statusCode: 403,
    });
  });

  it('switches active organization for valid members', async () => {
    membershipsService.getMembership.mockResolvedValue({ role: Role.MEMBER });

    const result = await service.switchOrganization('u1', 'org-2');

    expect(usersService.updateCurrentOrg).toHaveBeenCalledWith('u1', 'org-2');
    expect(result).toEqual({
      message: 'Active organization switched',
      organizationId: 'org-2',
      role: Role.MEMBER,
    });
  });
});
