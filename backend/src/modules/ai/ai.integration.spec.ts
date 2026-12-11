import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AiController } from './controllers/ai.controller';
import { AiOrchestratorService } from './services/ai-orchestrator.service';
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
import { ErrorCodes } from '../../shared/errors/error-codes';
import { ProposalAiStatus, Role } from '../../shared/enums';

describe('AI Intelligence HTTP Access & Plan Entitlements (Integration)', () => {
  const JWT_SECRET = 'ai-integration-secret-32-characters!!';
  const ORG_A = '11111111-1111-4111-8111-111111111111';
  const ORG_B = '22222222-2222-4222-8222-222222222222';
  const PROPOSAL_ID = '33333333-3333-4333-8333-333333333333';
  const ADMIN_USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const MEMBER_USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;
  let aiFeatureEnabled = true;

  const aiOrchestratorMock = {
    getSuggestionsForProposal: jest.fn(async () => ({
      proposalId: PROPOSAL_ID,
      aiConfigured: true,
      aiStatus: ProposalAiStatus.COMPLETED,
      aiSummary: 'Concise AI summary.',
      aiCategory: 'Technology',
      readinessBrief: null,
      projectBreakdown: null,
      quota: { used: 3, limit: 25 },
    })),
    enqueueProposalAnalysis: jest.fn(async () => ({
      queued: true,
      jobType: 'summarize-proposal',
    })),
    enqueueReadinessBrief: jest.fn(async () => ({
      queued: true,
      jobType: 'readiness-brief',
    })),
    enqueueProjectSuggestion: jest.fn(async () => ({
      queued: true,
      jobType: 'suggest-project',
    })),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [AiController],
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
            getMembership: jest.fn(async (userId: string, orgId: string) => {
              if (orgId !== ORG_A) return null;
              if (userId === ADMIN_USER) return { id: 'm-admin', role: Role.ADMIN };
              if (userId === MEMBER_USER) return { id: 'm-member', role: Role.MEMBER };
              return null;
            }),
          },
        },
        {
          provide: SubscriptionService,
          useValue: {
            getEntitlements: jest.fn(async () => ({
              planId: 'free',
              maxMembers: 5,
              maxProjects: 3,
              maxAiJobsMonthly: 25,
              features: { ai_analysis: aiFeatureEnabled },
              usage: { projects: 0, members: 2, tasks: 0, aiJobsMonthly: 3 },
              isActive: true,
            })),
          },
        },
        { provide: AiOrchestratorService, useValue: aiOrchestratorMock },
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

  beforeEach(() => {
    aiFeatureEnabled = true;
  });

  function bearer(userId: string): string {
    return `Bearer ${jwtService.sign({ sub: userId, email: `${userId}@test.local` })}`;
  }

  it('rejects cross-tenant AI access', async () => {
    const res = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/ai/suggestions`,
      {
        headers: {
          Authorization: bearer(ADMIN_USER),
          'x-organization-id': ORG_B,
        },
      },
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe(ErrorCodes.NOT_A_MEMBER);
  });

  it('blocks non-admin members from admin-only readiness brief & project plan endpoints', async () => {
    const res = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/ai/readiness-brief`,
      {
        method: 'POST',
        headers: {
          Authorization: bearer(MEMBER_USER),
          'x-organization-id': ORG_A,
        },
      },
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe(ErrorCodes.INSUFFICIENT_ROLE);
  });

  it('enforces PlanGuard feature flag on AI trigger endpoints', async () => {
    aiFeatureEnabled = false;
    const res = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/ai/analyze`,
      {
        method: 'POST',
        headers: {
          Authorization: bearer(ADMIN_USER),
          'x-organization-id': ORG_A,
        },
      },
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe(ErrorCodes.FEATURE_NOT_AVAILABLE);
  });

  it('queues analyze job with 202 and serves suggestions payload', async () => {
    const analyzeRes = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/ai/analyze`,
      {
        method: 'POST',
        headers: {
          Authorization: bearer(MEMBER_USER),
          'x-organization-id': ORG_A,
        },
      },
    );
    expect(analyzeRes.status).toBe(202);

    const getRes = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/ai/suggestions`,
      {
        headers: {
          Authorization: bearer(MEMBER_USER),
          'x-organization-id': ORG_A,
        },
      },
    );
    expect(getRes.status).toBe(200);
    const body = await getRes.json();
    expect(body.data.aiCategory).toBe('Technology');
    expect(body.data.quota).toEqual({ used: 3, limit: 25 });
  });
});
