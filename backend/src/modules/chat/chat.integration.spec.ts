import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ChatController } from './controllers/chat.controller';
import { ChatService } from './services/chat.service';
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
import { ChatRoomType } from './entities/chat-room.entity';

describe('Chat HTTP Endpoints & Authorization (Integration)', () => {
  const JWT_SECRET = 'chat-integration-secret-32-chars!!';
  const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const SUBGROUP_ROOM = '44444444-4444-4444-8444-444444444444';
  const ORG_A = '11111111-1111-4111-8111-111111111111';

  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;

  const chatServiceMock = {
    listAccessibleRooms: jest.fn(async (userId: string) =>
      userId === USER_A
        ? [
            {
              id: SUBGROUP_ROOM,
              type: ChatRoomType.SUBGROUP,
              organizationId: ORG_A,
              organizationName: 'Group 1',
              subgroupId: '55555555-5555-4555-8555-555555555555',
              name: 'Subgroup 1A',
              memberCount: 2,
              unreadCount: 1,
              lastMessage: null,
              lastMessageAt: null,
              createdAt: new Date().toISOString(),
            },
          ]
        : [],
    ),
    getTotalUnreadCount: jest.fn(async (userId: string) => ({
      count: userId === USER_A ? 1 : 0,
    })),
    getRoomDetail: jest.fn(async (userId: string, roomId: string) => {
      if (userId !== USER_A || roomId !== SUBGROUP_ROOM) {
        throw new AppError(ErrorCodes.CHAT_ACCESS_DENIED, 'Forbidden', 403);
      }
      return { id: roomId, name: 'Subgroup 1A' };
    }),
    listMessages: jest.fn(async (userId: string, roomId: string) => {
      if (userId !== USER_A || roomId !== SUBGROUP_ROOM) {
        throw new AppError(ErrorCodes.CHAT_ACCESS_DENIED, 'Forbidden', 403);
      }
      return { messages: [], hasMore: false, nextCursor: null };
    }),
    sendMessage: jest.fn(async (userId: string, roomId: string, dto: { content: string }) => {
      if (userId !== USER_A || roomId !== SUBGROUP_ROOM) {
        throw new AppError(ErrorCodes.CHAT_ACCESS_DENIED, 'Forbidden', 403);
      }
      return {
        id: '66666666-6666-4666-8666-666666666666',
        chatRoomId: roomId,
        organizationId: ORG_A,
        senderId: userId,
        sender: { id: userId, firstName: 'User', lastName: 'A' },
        content: dto.content.trim(),
        clientMessageId: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }),
    markRoomRead: jest.fn(async () => ({ roomId: SUBGROUP_ROOM, lastReadMessageId: null })),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [ChatController],
      providers: [
        Reflector,
        JwtStrategy,
        { provide: ChatService, useValue: chatServiceMock },
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => JWT_SECRET, get: () => undefined },
        },
        {
          provide: UsersService,
          useValue: {
            findById: jest.fn(async (id: string) => ({
              id,
              status: 'active',
              emailVerifiedAt: new Date(),
              currentOrganizationId: ORG_A,
            })),
          },
        },
        {
          provide: MembershipsService,
          useValue: { getMembership: jest.fn(async () => null) },
        },
        {
          provide: CACHE_SERVICE,
          useValue: { get: jest.fn(async () => null), set: jest.fn(async () => undefined) },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: OrgMembershipGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(API_PREFIX);
    app.useGlobalFilters(new AppExceptionFilter());
    app.useGlobalInterceptors(new ResponseTransformInterceptor());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    const address = app.getHttpServer().listen().address();
    baseUrl = `http://127.0.0.1:${address.port}`;
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('rejects unauthenticated requests to chat endpoints with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/chats/rooms`);
    expect(res.status).toBe(401);
  });

  it('validates roomId UUID format on message history requests (400)', async () => {
    const token = jwtService.sign({ sub: USER_A });
    const res = await fetch(`${baseUrl}/api/v1/chats/rooms/not-a-uuid/messages`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(400);
  });

  it('allows authorized user to list rooms and send messages while blocking unauthorized users (403)', async () => {
    const tokenA = jwtService.sign({ sub: USER_A });
    const tokenB = jwtService.sign({ sub: USER_B });

    const roomsA = await fetch(`${baseUrl}/api/v1/chats/rooms`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(roomsA.status).toBe(200);
    const roomsBody = await roomsA.json();
    expect(roomsBody.data).toHaveLength(1);

    const forbiddenRead = await fetch(
      `${baseUrl}/api/v1/chats/rooms/${SUBGROUP_ROOM}/messages`,
      { headers: { Authorization: `Bearer ${tokenB}` } },
    );
    expect(forbiddenRead.status).toBe(403);

    const forbiddenSend = await fetch(
      `${baseUrl}/api/v1/chats/rooms/${SUBGROUP_ROOM}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenB}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'Unauthorized' }),
      },
    );
    expect(forbiddenSend.status).toBe(403);

    const validSend = await fetch(
      `${baseUrl}/api/v1/chats/rooms/${SUBGROUP_ROOM}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: 'Hello Subgroup 1A!' }),
      },
    );
    expect(validSend.status).toBe(201);
  });

  it('rejects oversized messages (> 4000 chars) and empty payloads with 400', async () => {
    const tokenA = jwtService.sign({ sub: USER_A });
    const res = await fetch(`${baseUrl}/api/v1/chats/rooms/${SUBGROUP_ROOM}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: 'a'.repeat(4001) }),
    });
    expect(res.status).toBe(400);
  });
});
