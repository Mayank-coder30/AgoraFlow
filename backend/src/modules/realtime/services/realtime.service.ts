import { Injectable, Logger } from '@nestjs/common';
import { Server } from 'socket.io';
import { RealtimeEvent } from '../types/realtime-event.interface';

@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);
  private server: Server | null = null;

  setServer(server: Server): void {
    this.server = server;
    this.logger.log('WebSocket server initialized');
  }

  broadcastToOrg(
    orgId: string,
    eventName: string,
    payload: RealtimeEvent,
  ): void {
    if (!this.server) return;

    this.server.to(`org:${orgId}`).emit(eventName, payload);
    this.logger.debug(
      `Broadcast [${eventName}] to org:${orgId} (entity: ${payload.entityId})`,
    );
  }

  broadcastToUser(
    userId: string,
    eventName: string,
    payload: RealtimeEvent,
  ): void {
    if (!this.server) return;

    this.server.to(`user:${userId}`).emit(eventName, payload);
    this.logger.debug(`Broadcast [${eventName}] to user:${userId}`);
  }

  broadcastToProposal(
    proposalId: string,
    eventName: string,
    payload: RealtimeEvent,
  ): void {
    if (!this.server) return;

    this.server.to(`proposal:${proposalId}`).emit(eventName, payload);
    this.logger.debug(
      `Broadcast [${eventName}] to proposal:${proposalId} (entity: ${payload.entityId})`,
    );
  }

  broadcastToChatRoom(
    roomId: string,
    eventName: string,
    payload: RealtimeEvent,
  ): void {
    if (!this.server) return;

    this.server.to(`chat:${roomId}`).emit(eventName, payload);
    this.logger.debug(
      `Broadcast [${eventName}] to chat:${roomId} (entity: ${payload.entityId})`,
    );
  }

  evictUserFromRooms(userId: string, roomNames: string[]): void {
    if (!this.server || roomNames.length === 0) return;

    this.server.in(`user:${userId}`).socketsLeave(roomNames);
    this.logger.log(
      `Evicted user:${userId} from rooms: ${roomNames.join(', ')}`,
    );
  }
}
