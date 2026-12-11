import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Inject, Logger, forwardRef } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/services/users.service';
import { MembershipsService } from '../../organizations/services/memberships.service';
import { ProposalsService } from '../../proposals/services/proposals.service';
import { ChatService } from '../../chat/services/chat.service';
import { RealtimeService } from '../services/realtime.service';

@WebSocketGateway()
export class AppGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(AppGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    @Inject(forwardRef(() => MembershipsService))
    private readonly membershipsService: MembershipsService,
    @Inject(forwardRef(() => ProposalsService))
    private readonly proposalsService: ProposalsService,
    @Inject(forwardRef(() => ChatService))
    private readonly chatService: ChatService,
    private readonly realtimeService: RealtimeService,
  ) {}

  afterInit(server: Server): void {
    this.realtimeService.setServer(server);
    this.logger.log('WebSocket gateway initialized');
  }

  async handleConnection(client: Socket): Promise<void> {
    const token = client.handshake.auth?.token as string | undefined;

    if (!token) {
      client.emit('auth_error', { message: 'No token provided' });
      client.disconnect();
      return;
    }

    try {
      const secret = this.configService.getOrThrow<string>('auth.jwtSecret');
      const decoded = this.jwtService.verify(token, { secret });

      const user = await this.usersService.findById(decoded.sub);
      if (!user || user.status !== 'active' || !user.emailVerifiedAt) {
        client.emit('auth_error', { message: 'User not found, unverified, or suspended' });
        client.disconnect();
        return;
      }

      client.data.userId = user.id;
      client.join(`user:${user.id}`);

      this.logger.log(`Client connected: ${user.id} (${client.id})`);
    } catch {
      client.emit('auth_error', { message: 'Invalid or expired token' });
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket): void {
    const userId = client.data?.userId;
    if (userId) {
      this.logger.log(`Client disconnected: ${userId} (${client.id})`);
    }
  }

  @SubscribeMessage('join-org')
  async handleJoinOrg(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { orgId: string },
  ) {
    const userId = client.data?.userId;
    if (!userId || !data?.orgId || !isUUID(data.orgId)) {
      return { status: 'error', message: 'Invalid or missing userId or orgId' };
    }

    const membership = await this.membershipsService.getMembership(
      userId,
      data.orgId,
    );

    if (!membership) {
      return { status: 'error', message: 'Not a member of this organization' };
    }

    client.data.currentOrgId = data.orgId;
    client.join(`org:${data.orgId}`);
    this.logger.log(`User ${userId} joined org:${data.orgId}`);
    return { status: 'ok', orgId: data.orgId };
  }

  @SubscribeMessage('leave-org')
  handleLeaveOrg(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { orgId: string },
  ) {
    if (data?.orgId) {
      if (client.data?.currentOrgId === data.orgId) {
        client.data.currentOrgId = undefined;
      }
      client.leave(`org:${data.orgId}`);
      this.logger.log(
        `User ${client.data?.userId} left org:${data.orgId}`,
      );
    }
    return { status: 'ok' };
  }

  @SubscribeMessage('join-proposal')
  async handleJoinProposal(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { proposalId: string; orgId?: string },
  ) {
    const userId = client.data?.userId as string | undefined;
    const orgId = data?.orgId || (client.data?.currentOrgId as string | undefined);
    if (!userId || !data?.proposalId || !isUUID(data.proposalId) || !orgId || !isUUID(orgId)) {
      return { status: 'error', message: 'Invalid or missing userId, orgId, or proposalId' };
    }

    const membership = await this.membershipsService.getMembership(userId, orgId);
    if (!membership) {
      return { status: 'error', message: 'Not a member of this organization' };
    }

    try {
      await this.proposalsService.findAccessibleForUser(
        data.proposalId,
        orgId,
        userId,
        membership.role,
      );
    } catch {
      return { status: 'error', message: 'Proposal not accessible' };
    }

    client.join(`proposal:${data.proposalId}`);
    this.logger.log(`User ${userId} joined proposal:${data.proposalId}`);
    return { status: 'ok', proposalId: data.proposalId };
  }

  @SubscribeMessage('leave-proposal')
  handleLeaveProposal(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { proposalId: string },
  ) {
    if (data?.proposalId && isUUID(data.proposalId)) {
      client.leave(`proposal:${data.proposalId}`);
      this.logger.log(
        `User ${client.data?.userId} left proposal:${data.proposalId}`,
      );
    }
    return { status: 'ok' };
  }

  @SubscribeMessage('join-chat')
  async handleJoinChat(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const userId = client.data?.userId as string | undefined;
    if (!userId || !data?.roomId || !isUUID(data.roomId)) {
      return { status: 'error', message: 'Invalid or missing userId or roomId' };
    }

    try {
      await this.chatService.assertUserCanAccessRoom(userId, data.roomId);
    } catch {
      return { status: 'error', message: 'Not authorized to access this chat room' };
    }

    client.join(`chat:${data.roomId}`);
    this.logger.log(`User ${userId} joined chat:${data.roomId}`);
    return { status: 'ok', roomId: data.roomId };
  }

  @SubscribeMessage('leave-chat')
  handleLeaveChat(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    if (data?.roomId && isUUID(data.roomId)) {
      client.leave(`chat:${data.roomId}`);
      this.logger.log(
        `User ${client.data?.userId} left chat:${data.roomId}`,
      );
    }
    return { status: 'ok' };
  }
}
