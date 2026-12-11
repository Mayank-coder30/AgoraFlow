import { EventEmitter2 } from '@nestjs/event-emitter';
import { TasksService } from './tasks.service';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, TaskStatus } from '../../../shared/enums';

describe('TasksService (Dependencies, Milestones & Snapshot)', () => {
  let tasksRepository: {
    create: jest.Mock;
    bulkCreate: jest.Mock;
    findByIdAndOrg: jest.Mock;
    findByProjectAndOrg: jest.Mock;
    findByOrg: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let taskDependenciesRepository: {
    create: jest.Mock;
    findPair: jest.Mock;
    findEdgesByProject: jest.Mock;
    findDependenciesForTask: jest.Mock;
    findIncompleteBlockers: jest.Mock;
    findIncompleteBlockerCountsForProject: jest.Mock;
    deletePair: jest.Mock;
  };
  let projectsService: { findOne: jest.Mock };
  let milestonesService: { findOneForProject: jest.Mock };
  let membershipsService: { getMembership: jest.Mock };
  let organizationsService: { findById: jest.Mock };
  let usersService: { findById: jest.Mock };
  let mailService: { sendTaskAssignedEmail: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let service: TasksService;

  beforeEach(() => {
    tasksRepository = {
      create: jest.fn(async (d) => ({ id: 't1', ...d })),
      bulkCreate: jest.fn(async (items) => items),
      findByIdAndOrg: jest.fn(),
      findByProjectAndOrg: jest.fn(async () => [[], 0]),
      findByOrg: jest.fn(async () => [[], 0]),
      update: jest.fn(async () => undefined),
      softDelete: jest.fn(async () => undefined),
    };
    taskDependenciesRepository = {
      create: jest.fn(async (d) => ({ id: 'dep-1', ...d })),
      findPair: jest.fn(async () => null),
      findEdgesByProject: jest.fn(async () => []),
      findDependenciesForTask: jest.fn(async () => ({
        blockedBy: [],
        blocking: [],
      })),
      findIncompleteBlockers: jest.fn(async () => []),
      findIncompleteBlockerCountsForProject: jest.fn(async () => new Map()),
      deletePair: jest.fn(async () => 1),
    };
    projectsService = {
      findOne: jest.fn(async () => ({ id: 'p1', organizationId: 'org-1' })),
    };
    milestonesService = {
      findOneForProject: jest.fn(async (id, projectId) => ({
        id,
        projectId,
      })),
    };
    membershipsService = {
      getMembership: jest.fn(async () => ({ id: 'm1' })),
    };
    organizationsService = { findById: jest.fn(async () => ({ name: 'Org' })) };
    usersService = { findById: jest.fn(async () => null) };
    mailService = { sendTaskAssignedEmail: jest.fn(async () => undefined) };
    eventEmitter = { emit: jest.fn() };

    service = new TasksService(
      tasksRepository as any,
      taskDependenciesRepository as any,
      projectsService as any,
      milestonesService as any,
      membershipsService as any,
      organizationsService as any,
      usersService as any,
      mailService as any,
      eventEmitter as unknown as EventEmitter2,
    );
  });

  it('blocks marking a task as DONE when incomplete blocking tasks exist', async () => {
    tasksRepository.findByIdAndOrg.mockResolvedValue({
      id: 't2',
      projectId: 'p1',
      organizationId: 'org-1',
      title: 'Deploy API',
      status: TaskStatus.IN_PROGRESS,
      assignedTo: null,
    });
    taskDependenciesRepository.findIncompleteBlockers.mockResolvedValue([
      {
        id: 't1',
        title: 'Run Migrations',
        status: TaskStatus.TODO,
        priority: 'high',
        projectId: 'p1',
      },
    ]);

    await expect(
      service.update('t2', 'org-1', 'u1', { status: TaskStatus.DONE }),
    ).rejects.toMatchObject({
      code: ErrorCodes.TASK_BLOCKED_BY_DEPENDENCY,
      statusCode: 409,
    });
    expect(tasksRepository.update).not.toHaveBeenCalled();
  });

  it('emits post-update status and assignedTo in TASK_UPDATED snapshot while keeping statusBefore', async () => {
    tasksRepository.findByIdAndOrg.mockResolvedValue({
      id: 't1',
      projectId: 'p1',
      organizationId: 'org-1',
      title: 'Design Schema',
      status: TaskStatus.TODO,
      assignedTo: null,
    });

    const updated = await service.update('t1', 'org-1', 'u1', {
      status: TaskStatus.IN_PROGRESS,
      assignedTo: 'u2',
    });

    expect(updated.status).toBe(TaskStatus.IN_PROGRESS);
    expect(updated.assignedTo).toBe('u2');
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.TASK_UPDATED,
      expect.objectContaining({
        payload: expect.objectContaining({
          snapshot: expect.objectContaining({
            status: TaskStatus.IN_PROGRESS,
            statusBefore: TaskStatus.TODO,
            assignedTo: 'u2',
          }),
        }),
      }),
    );
  });

  it('detects transitive circular task dependencies (409 TASK_DEPENDENCY_CYCLE)', async () => {
    tasksRepository.findByIdAndOrg.mockImplementation(async (id: string) => ({
      id,
      projectId: 'p1',
      organizationId: 'org-1',
      title: `Task ${id}`,
    }));
    // Existing chain: t1 depends on t2, t2 depends on t3 -> trying to make t3 depend on t1 is a cycle!
    taskDependenciesRepository.findEdgesByProject.mockResolvedValue([
      { taskId: 't1', dependsOnTaskId: 't2' },
      { taskId: 't2', dependsOnTaskId: 't3' },
    ]);

    await expect(
      service.addDependency('t3', 't1', 'org-1', 'u1'),
    ).rejects.toMatchObject({
      code: ErrorCodes.TASK_DEPENDENCY_CYCLE,
      statusCode: 409,
    });
    expect(taskDependenciesRepository.create).not.toHaveBeenCalled();
  });

  it('rejects self-dependency and cross-project dependency', async () => {
    await expect(
      service.addDependency('t1', 't1', 'org-1', 'u1'),
    ).rejects.toMatchObject({
      code: ErrorCodes.INVALID_TASK_DEPENDENCY,
      statusCode: 400,
    });

    tasksRepository.findByIdAndOrg
      .mockResolvedValueOnce({ id: 't1', projectId: 'p1', organizationId: 'org-1' })
      .mockResolvedValueOnce({ id: 't2', projectId: 'p2', organizationId: 'org-1' });

    await expect(
      service.addDependency('t1', 't2', 'org-1', 'u1'),
    ).rejects.toMatchObject({
      code: ErrorCodes.INVALID_TASK_DEPENDENCY,
      statusCode: 400,
    });
  });
});
