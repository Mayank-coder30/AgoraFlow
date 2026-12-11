import { EventEmitter2 } from '@nestjs/event-emitter';
import { ProposalsService } from './proposals.service';
import { ProposalAccessService } from './proposal-access.service';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  EventType,
  GovernanceEventType,
  ProposalStage,
  Role,
  TaskPriority,
} from '../../../shared/enums';

describe('ProposalsService.convertToProject', () => {
  let proposalsRepository: {
    findByIdAndOrg: jest.Mock;
    update: jest.Mock;
  };
  let governanceEventsRepository: { create: jest.Mock };
  let subgroupsService: { getUserSubgroupIds: jest.Mock };
  let organizationsService: { findById: jest.Mock };
  let projectsService: { createFromProposal: jest.Mock; findBySourceProposalId: jest.Mock };
  let milestonesService: { createWithManager: jest.Mock };
  let tasksService: { bulkCreateForProject: jest.Mock };
  let aiOrchestratorService: { markSuggestionAccepted: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let managerMock: { query: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: ProposalsService;

  beforeEach(() => {
    proposalsRepository = {
      findByIdAndOrg: jest.fn(async () => ({
        id: 'prop-1',
        organizationId: 'org-1',
        subgroupId: null,
        creatorId: 'u1',
        title: 'SSO Rollout',
        stage: ProposalStage.APPROVED,
      })),
      update: jest.fn(async () => undefined),
    };
    governanceEventsRepository = { create: jest.fn(async (d) => d) };
    subgroupsService = { getUserSubgroupIds: jest.fn(async () => []) };
    organizationsService = { findById: jest.fn(async () => ({ id: 'org-1' })) };
    projectsService = {
      createFromProposal: jest.fn(async (d) => ({
        id: 'proj-1',
        name: d.name,
        description: d.description,
        sourceProposalId: d.sourceProposalId,
      })),
      findBySourceProposalId: jest.fn(async () => null),
    };
    milestonesService = {
      createWithManager: jest.fn(async (d) => ({
        id: 'ms-1',
        title: d.title,
        status: 'open',
      })),
    };
    tasksService = {
      bulkCreateForProject: jest.fn(async (d) =>
        d.items.map((item: any, idx: number) => ({
          id: `task-${idx + 1}`,
          title: item.title,
          status: 'todo',
          priority: item.priority ?? TaskPriority.MEDIUM,
          assignedTo: item.assignedTo ?? null,
        })),
      ),
    };
    aiOrchestratorService = {
      markSuggestionAccepted: jest.fn(async () => undefined),
    };
    eventEmitter = { emit: jest.fn() };

    managerMock = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM "proposals"')) {
          return [
            {
              id: 'prop-1',
              stage: ProposalStage.APPROVED,
              title: 'SSO Rollout',
              subgroup_id: null,
            },
          ];
        }
        return [];
      }),
    };

    dataSource = {
      transaction: jest.fn(async (cb) => cb(managerMock)),
    };

    service = new ProposalsService(
      proposalsRepository as any,
      governanceEventsRepository as any,
      new ProposalAccessService(),
      subgroupsService as any,
      organizationsService as any,
      eventEmitter as unknown as EventEmitter2,
      dataSource as any,
      undefined,
      projectsService as any,
      milestonesService as any,
      tasksService as any,
      aiOrchestratorService as any,
    );
  });

  it('rejects non-admin conversion attempts with 403', async () => {
    await expect(
      service.convertToProject('prop-1', 'org-1', 'u2', Role.MEMBER, {
        name: 'SSO Project',
        tasks: [{ title: 'Configure IdP' }],
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.INSUFFICIENT_PERMISSION,
      statusCode: 403,
    });
  });

  it('rejects double-conversion when proposal is already implemented', async () => {
    managerMock.query.mockResolvedValueOnce([
      {
        id: 'prop-1',
        stage: ProposalStage.IMPLEMENTED,
        title: 'SSO Rollout',
        subgroup_id: null,
      },
    ]);

    await expect(
      service.convertToProject('prop-1', 'org-1', 'u1', Role.ADMIN, {
        name: 'SSO Project',
        tasks: [{ title: 'Configure IdP' }],
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.PROPOSAL_ALREADY_IMPLEMENTED,
      statusCode: 409,
    });
  });

  it('creates project, milestone, confirmed tasks, marks AI suggestion accepted, and emits events post-commit', async () => {
    const result = await service.convertToProject(
      'prop-1',
      'org-1',
      'admin-1',
      Role.ADMIN,
      {
        name: 'Enterprise SSO Rollout',
        description: 'Execution workspace',
        suggestionId: 'ai-sug-1',
        createMilestone: true,
        milestoneTitle: 'Phase 1 Launch',
        tasks: [
          {
            title: 'Set up SAML metadata',
            priority: TaskPriority.HIGH,
            assignedTo: 'u3',
          },
          { title: 'Rollout beta', estimatedDaysFromStart: 7 },
        ],
      },
    );

    expect(result.project.id).toBe('proj-1');
    expect(result.milestone?.id).toBe('ms-1');
    expect(result.tasks).toHaveLength(2);
    expect(aiOrchestratorService.markSuggestionAccepted).toHaveBeenCalledWith(
      expect.objectContaining({
        suggestionId: 'ai-sug-1',
        createdProjectId: 'proj-1',
        confirmedBy: 'admin-1',
      }),
      managerMock,
    );
    expect(governanceEventsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: GovernanceEventType.PROPOSAL_CONVERTED_TO_PROJECT,
      }),
      managerMock,
    );

    const emittedTypes = eventEmitter.emit.mock.calls.map((c) => c[0]);
    expect(emittedTypes).toEqual([
      EventType.PROJECT_CREATED,
      EventType.MILESTONE_CREATED,
      EventType.TASK_CREATED,
      EventType.TASK_CREATED,
      EventType.PROPOSAL_STAGE_CHANGED,
      EventType.PROPOSAL_IMPLEMENTED,
    ]);
  });
});
