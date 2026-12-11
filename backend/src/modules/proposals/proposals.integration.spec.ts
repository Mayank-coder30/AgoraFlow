import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ProposalsController } from './controllers/proposals.controller';
import { CommentsController } from '../comments/controllers/comments.controller';
import { ProposalsService } from './services/proposals.service';
import { ProposalAccessService } from './services/proposal-access.service';
import { CommentsService } from '../comments/services/comments.service';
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
import { ProposalStage, Role } from '../../shared/enums';

describe('Proposals & Discussions HTTP Access & Tenant Isolation (Integration)', () => {
  const JWT_SECRET = 'proposals-integration-secret-32-chars!!';
  const ORG_A = '11111111-1111-4111-8111-111111111111';
  const ORG_B = '22222222-2222-4222-8222-222222222222';
  const PROPOSAL_ID = '33333333-3333-4333-8333-333333333333';
  const ADMIN_USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const MEMBER_USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;

  const membershipsMock: Record<string, { id: string; role: string } | null> = {
    [`${ADMIN_USER}:${ORG_A}`]: { id: 'm-admin', role: Role.ADMIN },
    [`${MEMBER_USER}:${ORG_A}`]: { id: 'm-member', role: Role.MEMBER },
  };

  let currentProposal = {
    id: PROPOSAL_ID,
    organizationId: ORG_A,
    creatorId: MEMBER_USER,
    subgroupId: null as string | null,
    title: 'Improve Onboarding',
    description: 'Guided setup flow',
    stage: ProposalStage.SUBMITTED,
    votingEndsAt: null as Date | null,
  };

  const accessService = new ProposalAccessService();

  const proposalsServiceMock = {
    create: jest.fn(async (orgId: string, userId: string, _role: string, dto: any) => {
      currentProposal = {
        ...currentProposal,
        organizationId: orgId,
        creatorId: userId,
        title: dto.title,
        description: dto.description,
        stage: dto.stage ?? ProposalStage.SUBMITTED,
      };
      return currentProposal;
    }),
    findAll: jest.fn(async () => ({
      data: [currentProposal],
      meta: { page: 1, total: 1 },
    })),
    findOne: jest.fn(async (_id: string, orgId: string, userId: string, role: string) => {
      if (orgId !== currentProposal.organizationId) {
        throw new AppError(ErrorCodes.PROPOSAL_NOT_FOUND, 'Proposal not found', 404);
      }
      return {
        ...currentProposal,
        permissions: accessService.computePermissions(userId, role, [], currentProposal),
      };
    }),
    transition: jest.fn(async (_id: string, _orgId: string, userId: string, role: string, dto: any) => {
      if (role !== Role.ADMIN && !(currentProposal.stage === ProposalStage.DRAFT && currentProposal.creatorId === userId && dto.stage === ProposalStage.SUBMITTED)) {
        throw new AppError(ErrorCodes.INSUFFICIENT_PERMISSION, 'Only administrators can transition stages', 403);
      }
      accessService.assertValidTransition(currentProposal.stage, dto.stage);
      currentProposal = { ...currentProposal, stage: dto.stage };
      return currentProposal;
    }),
    getTimeline: jest.fn(async () => ({ data: [], meta: { page: 1, total: 0 } })),
  };

  const commentsServiceMock = {
    list: jest.fn(async () => ({ data: [], meta: { page: 1, total: 0 } })),
    create: jest.fn(async (_proposalId: string, _orgId: string, userId: string, _role: string, dto: any) => {
      if (currentProposal.stage !== ProposalStage.DISCUSSION && currentProposal.stage !== ProposalStage.VOTING) {
        throw new AppError(ErrorCodes.DISCUSSION_CLOSED, 'Discussion is closed', 409);
      }
      return {
        id: '44444444-4444-4444-8444-444444444444',
        proposalId: PROPOSAL_ID,
        authorId: userId,
        content: dto.content,
      };
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [ProposalsController, CommentsController],
      providers: [
        Reflector,
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => JWT_SECRET },
        },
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
            getMembership: jest.fn(async (userId: string, orgId: string) => {
              return membershipsMock[`${userId}:${orgId}`] ?? null;
            }),
          },
        },
        { provide: ProposalsService, useValue: proposalsServiceMock },
        { provide: CommentsService, useValue: commentsServiceMock },
        {
          provide: SubscriptionService,
          useValue: {
            getEntitlements: jest.fn(async () => ({
              isActive: true,
              maxProjects: 100,
              usage: { projects: 0 },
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
    const server = app.getHttpServer();
    server?.closeAllConnections?.();
    await app.close();
  });

  function bearer(userId: string): string {
    return `Bearer ${jwtService.sign({ sub: userId, email: `${userId}@test.local` })}`;
  }

  it('enforces tenant isolation on proposals', async () => {
    const res = await fetch(`${baseUrl}/api/v1/proposals`, {
      headers: {
        Authorization: bearer(ADMIN_USER),
        'x-organization-id': ORG_B,
      },
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe(ErrorCodes.NOT_A_MEMBER);
  });

  it('blocks member governance stage transition and enforces comment stage gating', async () => {
    const memberTransition = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/transition`,
      {
        method: 'POST',
        headers: {
          Authorization: bearer(MEMBER_USER),
          'x-organization-id': ORG_A,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stage: ProposalStage.DISCUSSION }),
      },
    );
    expect(memberTransition.status).toBe(403);

    const earlyComment = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/comments`,
      {
        method: 'POST',
        headers: {
          Authorization: bearer(MEMBER_USER),
          'x-organization-id': ORG_A,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'Too early comment' }),
      },
    );
    expect(earlyComment.status).toBe(409);

    const adminDiscussion = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/transition`,
      {
        method: 'POST',
        headers: {
          Authorization: bearer(ADMIN_USER),
          'x-organization-id': ORG_A,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stage: ProposalStage.DISCUSSION }),
      },
    );
    expect(adminDiscussion.status).toBe(201);

    const validComment = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/comments`,
      {
        method: 'POST',
        headers: {
          Authorization: bearer(MEMBER_USER),
          'x-organization-id': ORG_A,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'Great idea!' }),
      },
    );
    expect(validComment.status).toBe(201);
  });
});
