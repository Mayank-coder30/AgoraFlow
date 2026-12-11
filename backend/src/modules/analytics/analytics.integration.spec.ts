import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AnalyticsController } from './controllers/analytics.controller';
import { AnalyticsService } from './services/analytics.service';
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
import { Role } from '../../shared/enums';

describe('Analytics & AI Reporting HTTP Security (Integration)', () => {
  const JWT_SECRET = 'analytics-integration-secret-32-chars!!';
  const ORG_A = '11111111-1111-4111-8111-111111111111';
  const ORG_B = '22222222-2222-4222-8222-222222222222';
  const ADMIN_USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const MEMBER_USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;
  let aiEnabled = true;

  const membershipsMock: Record<string, { id: string; role: string } | null> = {
    [`${ADMIN_USER}:${ORG_A}`]: { id: 'm-admin', role: Role.ADMIN },
    [`${MEMBER_USER}:${ORG_A}`]: { id: 'm-member', role: Role.MEMBER },
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [AnalyticsController],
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
              planId: 'free',
              features: { ai_analysis: aiEnabled, advanced_reports: false },
              usage: { projects: 1, members: 2, tasks: 5, aiJobsMonthly: 0 },
            })),
          },
        },
        {
          provide: AnalyticsService,
          useValue: {
            getOverview: jest.fn(async (orgId: string, days: number) => ({
              organizationId: orgId,
              windowDays: days,
              tasks: { total: 5 },
            })),
            getProjectAnalytics: jest.fn(async () => []),
            getGovernanceAnalytics: jest.fn(async () => ({})),
            getLatestAiReport: jest.fn(async () => ({
              aiConfigured: true,
              report: null,
              quota: { used: 0, limit: 25 },
            })),
            generateAiReport: jest.fn(async (orgId: string) => ({
              aiConfigured: true,
              report: { id: 'rep-1', organizationId: orgId },
              quota: { used: 1, limit: 25 },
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
    aiEnabled = true;
  });

  function signToken(userId: string) {
    return jwtService.sign({ sub: userId, email: `${userId}@example.com` });
  }

  async function requestJson(
    method: string,
    path: string,
    userId: string,
    orgId: string,
  ) {
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${signToken(userId)}`,
        'x-organization-id': orgId,
      },
    });
    const json = await res.json();
    return { status: res.status, body: json };
  }

  it('rejects non-members from reading org analytics (tenant isolation)', async () => {
    const res = await requestJson('GET', '/analytics/overview', ADMIN_USER, ORG_B);
    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe(ErrorCodes.NOT_A_MEMBER);
  });

  it('validates AnalyticsQueryDto window bounds', async () => {
    const invalid = await requestJson(
      'GET',
      '/analytics/overview?days=2',
      ADMIN_USER,
      ORG_A,
    );
    expect(invalid.status).toBe(400);

    const valid = await requestJson(
      'GET',
      '/analytics/overview?days=30',
      MEMBER_USER,
      ORG_A,
    );
    expect(valid.status).toBe(200);
    expect(valid.body.data.windowDays).toBe(30);
  });

  it('restricts POST /analytics/ai-report to ADMIN and checks ai_analysis feature', async () => {
    const memberRes = await requestJson(
      'POST',
      '/analytics/ai-report',
      MEMBER_USER,
      ORG_A,
    );
    expect(memberRes.status).toBe(403);

    aiEnabled = false;
    const planRes = await requestJson(
      'POST',
      '/analytics/ai-report',
      ADMIN_USER,
      ORG_A,
    );
    expect(planRes.status).toBe(403);
    expect(planRes.body.error?.code).toBe(ErrorCodes.FEATURE_NOT_AVAILABLE);

    aiEnabled = true;
    const okRes = await requestJson(
      'POST',
      '/analytics/ai-report?days=30',
      ADMIN_USER,
      ORG_A,
    );
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.report.id).toBe('rep-1');
  });
});
