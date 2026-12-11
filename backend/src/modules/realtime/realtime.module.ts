import { Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersModule } from '../users/users.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ProposalsModule } from '../proposals/proposals.module';
import { ChatModule } from '../chat/chat.module';
import { AppGateway } from './gateway/app.gateway';
import { RealtimeService } from './services/realtime.service';
import { RealtimeListener } from './listeners/realtime.listener';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('auth.jwtSecret'),
      }),
    }),
    UsersModule,
    forwardRef(() => OrganizationsModule),
    forwardRef(() => ProposalsModule),
    forwardRef(() => ChatModule),
  ],
  providers: [AppGateway, RealtimeService, RealtimeListener],
  exports: [RealtimeService],
})
export class RealtimeModule {}
