import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ProjectsController } from './controllers/projects.controller';
import { TasksController } from '../tasks/controllers/tasks.controller';
import { ProposalsController } from '../proposals/controllers/proposals.controller';
import { ProjectsService } from './services/projects.service';
import { MilestonesService } from './services/milestones.service';
import { TasksService } from '../tasks/services/tasks.service';
import { ProposalsService } from '../proposals/services/proposals.service';
import { SubscriptionService } from '../billing/services/subscription.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OrgMembershipGuard } from '../../common/guards/org-membership.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { MembershipsService } from '../organizations/services/memberships.service';
import { UsersService } from '../users/services/users.service';
import { CACHE_SERVICE } from '../../infrastructure/cache';
import { AppExceptionFilter } from '../../common/filters/app-exception.filter';
import { ResponseTransformInterceptor } from '../../common/interceptors/response-transform.interceptor';
import { API_PREFIX } from '../../shared/constants';
import { AppError } from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';
import { Role } from '../../shared/enums';

describe('Projects, Tasks & Proposal Conversion Security (Integration)', () => {
  const JWT_SECRET = 'phase6-integration-secret-32-chars!!';
  const ORG_A = '11111111-1111-4111-8111-111111111111';
  const ORG_B = '22222222-2222-4222-8222-222222222222';
  const PROJECT_ID = '33333333-3333-4333-8333-333333333333';
  const TASK_ID = '44444444-4444-4444-8444-444444444444';
  const BLOCKER_ID = '55555555-5555-4555-8555-555555555555';
  const PROPOSAL_ID = '66666666-6666-4666-8666-666666666666';
  const ADMIN_USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const MEMBER_USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;
  let maxProjectsLimit = 10;
  let currentProjectsCount = 0;

  const membershipsMock: Record<string, { id: string; role: string } | null> = {
    [`${ADMIN_USER}:${ORG_A}`]: { id: 'm-admin', role: Role.ADMIN },
    [`${MEMBER_USER}:${ORG_A}`]: { id: 'm-member', role: Role.MEMBER },
    [`${ADMIN_USER}:${ORG_B}`]: { id: 'm-admin-b', role: Role.ADMIN },
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [ProjectsController, TasksController, ProposalsController],
      providers: [
        Reflector,
        JwtStrategy,
        { provide: ConfigService, useValue: { getOrThrow: () => JWT_SECRET } },
        {
          provide: CACHE_SERVICE,
          useValue: {
            get: jest.fn(async () => null),
            set: jest.fn(async () => undefined),
          },
        },
        {
          provide: UsersService,
          useValue: {
            findById: jest.fn(async (id: string) => ({
              id,
              status: 'active',
              emailVerifiedAt: new Date(),
            })),
          },
        },
        {
          provide: MembershipsService,
          useValue: {
            getMembership: jest.fn(
              async (userId: string, orgId: string) =>
                membershipsMock[`${userId}:${orgId}`] ?? null,
            ),
          },
        },
        {
          provide: SubscriptionService,
          useValue: {
            getEntitlements: jest.fn(async () => ({
              isActive: true,
              maxProjects: maxProjectsLimit,
              usage: { projects: currentProjectsCount },
            })),
          },
        },
        {
          provide: ProjectsService,
          useValue: {
            create: jest.fn(async (orgId: string, userId: string, dto: any) => ({
              id: PROJECT_ID,
              organizationId: orgId,
              createdBy: userId,
              ...dto,
            })),
            findAll: jest.fn(async () => ({ data: [], meta: { page: 1, total: 0 } })),
            findOne: jest.fn(async (id: string, orgId: string) => {
              if (orgId !== ORG_A || id !== PROJECT_ID) {
                throw new AppError(ErrorCodes.PROJECT_NOT_FOUND, 'Project not found', 404);
              }
              return { id, organizationId: orgId, name: 'Alpha' };
            }),
            getProgress: jest.fn(async (id: string, orgId: string) => {
              if (orgId !== ORG_A) {
                throw new AppError(ErrorCodes.PROJECT_NOT_FOUND, 'Project not found', 404);
              }
              return { totalTasks: 4, doneTasks: 2, progressPercentage: 50 };
            }),
          },
        },
        {
          provide: MilestonesService,
          useValue: {
            findAllByProject: jest.fn(async (_id: string, orgId: string) => {
              if (orgId !== ORG_A) {
                throw new AppError(ErrorCodes.PROJECT_NOT_FOUND, 'Project not found', 404);
              }
              return [{ id: 'ms-1', title: 'Kickoff', progressPercentage: 50 }];
            }),
            create: jest.fn(async (projectId: string, orgId: string, _u: string, dto: any) => ({
              id: 'ms-1',
              projectId,
              organizationId: orgId,
              title: dto.title,
            })),
          },
        },
        {
          provide: TasksService,
          useValue: {
            addDependency: jest.fn(async (id: string, blockerId: string) => {
              if (blockerId === BLOCKER_ID) {
                throw new AppError(
                  ErrorCodes.TASK_DEPENDENCY_CYCLE,
                  'Cycle detected',
                  409,
                );
              }
              return { blockedBy: [{ id: blockerId }], blocking: [], taskId: id };
            }),
          },
        },
        {
          provide: ProposalsService,
          useValue: {
            convertToProject: jest.fn(async (id: string, orgId: string) => ({
              project: { id: PROJECT_ID, name: 'Converted Project', sourceProposalId: id, orgId },
              milestone: null,
              tasks: [{ id: TASK_ID, title: 'Kickoff task' }],
            })),
          },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: OrgMembershipGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(API_PREFIX);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    app.useGlobalInterceptors(new ResponseTransformInterceptor());
    await app.init();
    await app.listen(0);
    baseUrl = await app.getUrl();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    maxProjectsLimit = 10;
    currentProjectsCount = 0;
  });

  function signToken(userId: string) {
    return jwtService.sign({ sub: userId, email: `${userId}@example.com` });
  }

  async function requestJson(
    method: string,
    path: string,
    userId: string,
    orgId: string,
    body?: Record<string, unknown>,
  ) {
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${signToken(userId)}`,
        'x-organization-id': orgId,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, body: json };
  }

  it('enforces @RequireLimit(projects) when creating a project', async () => {
    maxProjectsLimit = 1;
    currentProjectsCount = 1;

    const res = await requestJson('POST', '/projects', ADMIN_USER, ORG_A, {
      name: 'Over Limit Project',
    });

    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe(ErrorCodes.PLAN_LIMIT_EXCEEDED);
  });

  it('prevents cross-tenant access to project progress and milestones', async () => {
    const progressRes = await requestJson(
      'GET',
      `/projects/${PROJECT_ID}/progress`,
      ADMIN_USER,
      ORG_B,
    );
    expect(progressRes.status).toBe(404);
    expect(progressRes.body.error?.code).toBe(ErrorCodes.PROJECT_NOT_FOUND);

    const msRes = await requestJson(
      'GET',
      `/projects/${PROJECT_ID}/milestones`,
      ADMIN_USER,
      ORG_B,
    );
    expect(msRes.status).toBe(404);
  });

  it('validates dependency UUIDs and surfaces cycle 409 error', async () => {
    const invalidRes = await requestJson(
      'POST',
      `/tasks/${TASK_ID}/dependencies`,
      ADMIN_USER,
      ORG_A,
      { dependsOnTaskId: 'not-a-uuid' },
    );
    expect(invalidRes.status).toBe(400);

    const cycleRes = await requestJson(
      'POST',
      `/tasks/${TASK_ID}/dependencies`,
      ADMIN_USER,
      ORG_A,
      { dependsOnTaskId: BLOCKER_ID },
    );
    expect(cycleRes.status).toBe(409);
    expect(cycleRes.body.error?.code).toBe(ErrorCodes.TASK_DEPENDENCY_CYCLE);
  });

  it('enforces Role.ADMIN and DTO validation on POST /proposals/:id/convert-to-project', async () => {
    const memberRes = await requestJson(
      'POST',
      `/proposals/${PROPOSAL_ID}/convert-to-project`,
      MEMBER_USER,
      ORG_A,
      { name: 'Converted', tasks: [{ title: 'Task 1' }] },
    );
    expect(memberRes.status).toBe(403);

    const emptyTasksRes = await requestJson(
      'POST',
      `/proposals/${PROPOSAL_ID}/convert-to-project`,
      ADMIN_USER,
      ORG_A,
      { name: 'Converted', tasks: [] },
    );
    expect(emptyTasksRes.status).toBe(400);

    const okRes = await requestJson(
      'POST',
      `/proposals/${PROPOSAL_ID}/convert-to-project`,
      ADMIN_USER,
      ORG_A,
      { name: 'Converted', tasks: [{ title: 'Task 1' }] },
    );
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.project.id).toBe(PROJECT_ID);
  });
});
