import { EventEmitter2 } from '@nestjs/event-emitter';
import { SubgroupsService } from './subgroups.service';
import { ErrorCodes } from '../../../shared/errors';
import { EventType } from '../../../shared/enums';

describe('SubgroupsService', () => {
  let subgroupsRepository: {
    findByOrg: jest.Mock;
    findByIdAndOrg: jest.Mock;
    findByIdsAndOrg: jest.Mock;
    findByNameAndOrg: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    replaceMembershipSubgroups: jest.Mock;
  };
  let membershipsRepository: { findByIdAndOrg: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let service: SubgroupsService;

  beforeEach(() => {
    subgroupsRepository = {
      findByOrg: jest.fn(),
      findByIdAndOrg: jest.fn(),
      findByIdsAndOrg: jest.fn(),
      findByNameAndOrg: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      replaceMembershipSubgroups: jest.fn(),
    };
    membershipsRepository = { findByIdAndOrg: jest.fn() };
    eventEmitter = { emit: jest.fn() };

    service = new SubgroupsService(
      subgroupsRepository as any,
      membershipsRepository as any,
      eventEmitter as unknown as EventEmitter2,
    );
  });

  it('rejects duplicate subgroup names in the same organization', async () => {
    subgroupsRepository.findByNameAndOrg.mockResolvedValue({ id: 'sg1' });

    await expect(
      service.create('org-1', 'u1', { name: 'Engineering' }),
    ).rejects.toMatchObject({
      code: ErrorCodes.SUBGROUP_NAME_TAKEN,
      statusCode: 409,
    });
  });

  it('rejects cross-organization subgroup assignment', async () => {
    membershipsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'm1',
      userId: 'u2',
      organizationId: 'org-1',
    });
    // Only 1 of 2 IDs belongs to org-1
    subgroupsRepository.findByIdsAndOrg.mockResolvedValue([{ id: 'sg-org1', name: 'Eng' }]);

    await expect(
      service.assignMemberSubgroups('org-1', 'm1', 'u1', ['sg-org1', 'sg-other-org']),
    ).rejects.toMatchObject({
      code: ErrorCodes.INVALID_SUBGROUP,
      statusCode: 400,
    });
    expect(subgroupsRepository.replaceMembershipSubgroups).not.toHaveBeenCalled();
  });

  it('assigns valid subgroups and emits MEMBER_SUBGROUPS_UPDATED', async () => {
    membershipsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'm1',
      userId: 'u2',
      organizationId: 'org-1',
    });
    subgroupsRepository.findByIdsAndOrg.mockResolvedValue([
      { id: 'sg1', name: 'Engineering' },
    ]);

    const res = await service.assignMemberSubgroups('org-1', 'm1', 'u1', ['sg1']);

    expect(subgroupsRepository.replaceMembershipSubgroups).toHaveBeenCalledWith(
      'm1',
      'org-1',
      ['sg1'],
    );
    expect(res.subgroups).toEqual([{ id: 'sg1', name: 'Engineering' }]);
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.MEMBER_SUBGROUPS_UPDATED,
      expect.objectContaining({ organizationId: 'org-1' }),
    );
  });
});
