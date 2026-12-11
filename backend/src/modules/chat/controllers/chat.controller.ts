import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequestContext } from '../../../shared/interfaces';
import { ChatService } from '../services/chat.service';
import {
  ListChatMessagesDto,
  MarkChatReadDto,
  SendChatMessageDto,
} from '../dto';

@Controller('chats')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get('rooms')
  async listRooms(@CurrentUser() user: RequestContext) {
    return this.chatService.listAccessibleRooms(user.userId);
  }

  @Get('unread-count')
  async getTotalUnreadCount(@CurrentUser() user: RequestContext) {
    return this.chatService.getTotalUnreadCount(user.userId);
  }

  @Get('rooms/:roomId')
  async getRoomDetail(
    @CurrentUser() user: RequestContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
  ) {
    return this.chatService.getRoomDetail(user.userId, roomId);
  }

  @Get('rooms/:roomId/messages')
  async listMessages(
    @CurrentUser() user: RequestContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Query() query: ListChatMessagesDto,
  ) {
    return this.chatService.listMessages(user.userId, roomId, query);
  }

  @Post('rooms/:roomId/messages')
  @HttpCode(HttpStatus.CREATED)
  async sendMessage(
    @CurrentUser() user: RequestContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() dto: SendChatMessageDto,
  ) {
    return this.chatService.sendMessage(user.userId, roomId, dto);
  }

  @Post('rooms/:roomId/read')
  @HttpCode(HttpStatus.OK)
  async markRoomRead(
    @CurrentUser() user: RequestContext,
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Body() dto: MarkChatReadDto,
  ) {
    return this.chatService.markRoomRead(
      user.userId,
      roomId,
      dto.lastReadMessageId,
    );
  }
}
