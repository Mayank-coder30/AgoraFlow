import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { OrganizationsController } from './controllers/organizations.controller';
import { OrganizationsService } from './services/organizations.service';
import { InvitesService } from './services/invites.service';
import { MembershipsService } from './services/memberships.service';
import { SubgroupsService } from './services/subgroups.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OrgMembershipGuard } from '../../common/guards/org-membership.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { LimitGuard } from '../billing/guards/limit.guard';
import { SubscriptionService } from '../billing/services/subscription.service';
import { UsersService } from '../users/services/users.service';
import { CACHE_SERVICE } from '../../infrastructure/cache';
import { AppExceptionFilter } from '../../common/filters/app-exception.filter';
import { ResponseTransformInterceptor } from '../../common/interceptors/response-transform.interceptor';
import { API_PREFIX } from '../../shared/constants';
import { Permission, Role } from '../../shared/enums';
import { ConfigService } from '@nestjs/config';

describe('Organizations HTTP Access & Tenant Isolation (Integration)', () => {
  const JWT_SECRET = 'integration-test-secret-key-32-chars!!';
  const ORG_A = '11111111-1111-4111-8111-111111111111';
  const ORG_B = '22222222-2222-4222-8222-222222222222';
  const ADMIN_USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const MEMBER_USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;

  const membershipsMock: Record<string, { id: string; role: string } | null> = {
    [`${ADMIN_USER}:${ORG_A}`]: { id: 'm-admin', role: Role.ADMIN },
    [`${MEMBER_USER}:${ORG_A}`]: { id: 'm-member', role: Role.MEMBER },
  };

  const organizationsServiceMock = {
    findById: jest.fn(async (id: string) => ({ id, name: 'Org A', slug: 'org-a' })),
    updateSettings: jest.fn(async (id: string, _userId: string, dto: any) => ({
      id,
      name: dto.name ?? 'Org A',
      restrictVotingToSubgroup: dto.restrictVotingToSubgroup ?? false,
    })),
    createOrganization: jest.fn(),
    listUserOrganizations: jest.fn(),
    switchOrganization: jest.fn(),
  };

  const subgroupsServiceMock = {
    list: jest.fn(async () => []),
    create: jest.fn(async (_orgId: string, _userId: string, dto: any) => ({
      id: '33333333-3333-4333-8333-333333333333',
      name: dto.name,
    })),
  };

  const invitesServiceMock = {
    createShareLink: jest.fn(async () => ({
      id: '44444444-4444-4444-8444-444444444444',
      token: 'share-tok',
      role: Role.MEMBER,
      maxUses: 25,
      usesCount: 0,
      expiresAt: new Date().toISOString(),
    })),
    listPendingInvites: jest.fn(async () => []),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [OrganizationsController],
      providers: [
        Reflector,
        JwtStrategy,
        LimitGuard,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: () => JWT_SECRET,
          },
        },
        {
          provide: UsersService,
          useValue: {
            findById: async (id: string) => ({
              id,
              status: 'active',
              emailVerifiedAt: new Date(),
              currentOrganizationId: ORG_A,
            }),
          },
        },
        {
          provide: MembershipsService,
          useValue: {
            getMembership: async (userId: string, orgId: string) =>
              membershipsMock[`${userId}:${orgId}`] ?? null,
            listOrgMembers: async () => [],
          },
        },
        {
          provide: CACHE_SERVICE,
          useValue: {
            get: async () => null,
            set: async () => undefined,
          },
        },
        {
          provide: SubscriptionService,
          useValue: {
            getEntitlements: async () => ({
              planId: 'free',
              maxMembers: 5,
              maxProjects: 3,
              features: {},
              usage: { projects: 0, members: 2, tasks: 0 },
              isActive: true,
            }),
          },
        },
        { provide: OrganizationsService, useValue: organizationsServiceMock },
        { provide: InvitesService, useValue: invitesServiceMock },
        { provide: SubgroupsService, useValue: subgroupsServiceMock },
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

    await app.listen(0);
    const addr = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${addr.port}/${API_PREFIX}`;
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    app.getHttpServer().closeAllConnections?.();
    await app.close();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/organizations/current`);
    expect(res.status).toBe(401);
  });

  it('rejects malformed x-organization-id header with 400 VALIDATION_ERROR', async () => {
    const token = jwtService.sign({ sub: ADMIN_USER });
    const res = await fetch(`${baseUrl}/organizations/current`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-organization-id': 'invalid-uuid',
      },
    });
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks cross-tenant access to Org B with 403 NOT_A_MEMBER', async () => {
    const token = jwtService.sign({ sub: ADMIN_USER });
    const res = await fetch(`${baseUrl}/organizations/current`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-organization-id': ORG_B,
      },
    });
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.error.code).toBe('NOT_A_MEMBER');
  });

  it('blocks member from updating organization settings or creating subgroups (403)', async () => {
    const token = jwtService.sign({ sub: MEMBER_USER });

    const settingsRes = await fetch(`${baseUrl}/organizations/current/settings`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-organization-id': ORG_A,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Hijacked' }),
    });
    expect(settingsRes.status).toBe(403);

    const subgroupRes = await fetch(`${baseUrl}/organizations/subgroups`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-organization-id': ORG_A,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Security' }),
    });
    expect(subgroupRes.status).toBe(403);
  });

  it('allows admin to inspect permissions, update settings, create subgroups, and generate share links', async () => {
    const token = jwtService.sign({ sub: ADMIN_USER });
    const headers = {
      Authorization: `Bearer ${token}`,
      'x-organization-id': ORG_A,
      'Content-Type': 'application/json',
    };

    const permRes = await fetch(`${baseUrl}/organizations/my-permissions`, { headers });
    const permBody = await permRes.json();
    expect(permRes.status).toBe(200);
    expect(permBody.data.permissions).toContain(Permission.ORG_UPDATE_SETTINGS);

    const settingsRes = await fetch(`${baseUrl}/organizations/current/settings`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'Org A Updated', restrictVotingToSubgroup: true }),
    });
    expect(settingsRes.status).toBe(200);

    const sgRes = await fetch(`${baseUrl}/organizations/subgroups`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Engineering' }),
    });
    expect(sgRes.status).toBe(201);

    const shareRes = await fetch(`${baseUrl}/organizations/invites/share-link`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ maxUses: 25 }),
    });
    expect(shareRes.status).toBe(201);
  });

  it('enforces DTO whitelist validation on settings updates (400)', async () => {
    const token = jwtService.sign({ sub: ADMIN_USER });
    const res = await fetch(`${baseUrl}/organizations/current/settings`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-organization-id': ORG_A,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ unknownField: 'hack' }),
    });
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});
