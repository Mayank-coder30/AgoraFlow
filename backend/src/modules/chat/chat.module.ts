import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatRoom } from './entities/chat-room.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatReadState } from './entities/chat-read-state.entity';
import { ChatRepository } from './repositories/chat.repository';
import { ChatService } from './services/chat.service';
import { ChatController } from './controllers/chat.controller';
import { ChatRoomsListener } from './listeners/chat-rooms.listener';
import { OrganizationsModule } from '../organizations/organizations.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ChatRoom, ChatMessage, ChatReadState]),
    forwardRef(() => OrganizationsModule),
    UsersModule,
  ],
  controllers: [ChatController],
  providers: [ChatRepository, ChatService, ChatRoomsListener],
  exports: [ChatService],
})
export class ChatModule {}
