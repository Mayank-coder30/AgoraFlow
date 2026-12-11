import { EventEmitter2 } from '@nestjs/event-emitter';
import { MilestonesService } from './milestones.service';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role } from '../../../shared/enums';

describe('MilestonesService', () => {
  let milestonesRepository: {
    create: jest.Mock;
    findByIdAndProject: jest.Mock;
    findByProjectWithCounts: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let projectsRepository: {
    findByIdAndOrg: jest.Mock;
  };
  let eventEmitter: { emit: jest.Mock };
  let service: MilestonesService;

  beforeEach(() => {
    milestonesRepository = {
      create: jest.fn(async (data) => ({
        id: 'ms-1',
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      })),
      findByIdAndProject: jest.fn(),
      findByProjectWithCounts: jest.fn(async () => []),
      update: jest.fn(async () => undefined),
      delete: jest.fn(async () => undefined),
    };
    projectsRepository = {
      findByIdAndOrg: jest.fn(async (id, orgId) =>
        id === 'proj-1' && orgId === 'org-1'
          ? { id: 'proj-1', organizationId: 'org-1', createdBy: 'owner-1' }
          : null,
      ),
    };
    eventEmitter = { emit: jest.fn() };

    service = new MilestonesService(
      milestonesRepository as any,
      projectsRepository as any,
      eventEmitter as unknown as EventEmitter2,
    );
  });

  it('creates a milestone for an active org project and emits MILESTONE_CREATED', async () => {
    const result = await service.create('proj-1', 'org-1', 'u1', {
      title: 'Beta Launch',
      description: 'First release milestone',
    });

    expect(result.title).toBe('Beta Launch');
    expect(result.progressPercentage).toBe(0);
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.MILESTONE_CREATED,
      expect.objectContaining({
        organizationId: 'org-1',
        triggeredBy: 'u1',
        payload: expect.objectContaining({
          entityId: 'ms-1',
          projectId: 'proj-1',
        }),
      }),
    );
  });

  it('throws PROJECT_NOT_FOUND when creating a milestone on a foreign or missing project', async () => {
    await expect(
      service.create('proj-foreign', 'org-1', 'u1', { title: 'Test' }),
    ).rejects.toMatchObject({ code: ErrorCodes.PROJECT_NOT_FOUND, statusCode: 404 });
  });

  it('computes milestone progress percentage from completed and total tasks', async () => {
    milestonesRepository.findByProjectWithCounts.mockResolvedValue([
      {
        id: 'ms-1',
        organizationId: 'org-1',
        projectId: 'proj-1',
        title: 'Phase 1',
        status: 'open',
        totalTasks: 4,
        completedTasks: 3,
      },
    ]);

    const list = await service.findAllByProject('proj-1', 'org-1');
    expect(list[0].progressPercentage).toBe(75);
  });

  it('blocks non-admin members who do not own the project or milestone from updating', async () => {
    milestonesRepository.findByIdAndProject.mockResolvedValue({
      id: 'ms-1',
      projectId: 'proj-1',
      organizationId: 'org-1',
      createdBy: 'creator-1',
      title: 'Kickoff',
      status: 'open',
    });

    await expect(
      service.update('ms-1', 'proj-1', 'org-1', 'other-member', Role.MEMBER, {
        status: 'completed',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.INSUFFICIENT_ROLE, statusCode: 403 });
  });
});
