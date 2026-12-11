import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AttachmentsController } from './controllers/attachments.controller';
import { AttachmentsService } from './services/attachments.service';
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
import { Role } from '../../shared/enums';

describe('Attachments Upload & Download (Integration)', () => {
  const JWT_SECRET = 'attachments-integration-secret-32-ch!';
  const ORG_A = '11111111-1111-4111-8111-111111111111';
  const ORG_B = '22222222-2222-4222-8222-222222222222';
  const PROPOSAL_ID = '33333333-3333-4333-8333-333333333333';
  const ATT_ID = '44444444-4444-4444-8444-444444444444';
  const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [AttachmentsController],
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
            getMembership: jest.fn(async (userId: string, orgId: string) =>
              userId === USER_A && orgId === ORG_A
                ? { id: 'm1', role: Role.MEMBER }
                : null,
            ),
          },
        },
        {
          provide: AttachmentsService,
          useValue: {
            upload: jest.fn(async (orgId, userId, _role, entityType, entityId, file) => ({
              id: ATT_ID,
              organizationId: orgId,
              uploadedBy: userId,
              entityType,
              entityId,
              originalName: file.originalname,
              mimeType: file.mimetype,
              sizeBytes: file.size,
            })),
            list: jest.fn(async () => []),
            download: jest.fn(async () => ({
              attachment: {
                id: ATT_ID,
                originalName: 'plan.txt',
                mimeType: 'text/plain',
              },
              buffer: Buffer.from('TaskForge binary stream ok'),
            })),
            remove: jest.fn(async () => undefined),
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

  function signToken(userId: string) {
    return jwtService.sign({ sub: userId, email: `${userId}@example.com` });
  }

  it('streams raw file bytes on download without JSON envelope wrapping', async () => {
    const res = await fetch(`${baseUrl}/api/v1/attachments/${ATT_ID}/download`, {
      headers: {
        Authorization: `Bearer ${signToken(USER_A)}`,
        'x-organization-id': ORG_A,
      },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('plan.txt');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const text = await res.text();
    expect(text).toBe('TaskForge binary stream ok');
  });

  it('rejects uploads to unauthorized organizations and invalid query types', async () => {
    const form = new FormData();
    form.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');

    const crossOrg = await fetch(
      `${baseUrl}/api/v1/attachments/upload?entityType=proposal&entityId=${PROPOSAL_ID}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${signToken(USER_A)}`,
          'x-organization-id': ORG_B,
        },
        body: form,
      },
    );
    expect(crossOrg.status).toBe(403);

    const badType = await fetch(
      `${baseUrl}/api/v1/attachments/upload?entityType=invalid&entityId=${PROPOSAL_ID}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${signToken(USER_A)}`,
          'x-organization-id': ORG_A,
        },
        body: form,
      },
    );
    expect(badType.status).toBe(400);

    const validUpload = await fetch(
      `${baseUrl}/api/v1/attachments/upload?entityType=proposal&entityId=${PROPOSAL_ID}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${signToken(USER_A)}`,
          'x-organization-id': ORG_A,
        },
        body: form,
      },
    );
    expect(validUpload.status).toBe(201);
    const json = await validUpload.json();
    expect(json.data.originalName).toBe('notes.txt');
  });
});
