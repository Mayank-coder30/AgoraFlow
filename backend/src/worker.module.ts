import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Organization } from './modules/organizations/entities/organization.entity';
import { User } from './modules/users/entities/user.entity';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { LoggerModule } from 'nestjs-pino';
import {
  databaseConfig,
  redisConfig,
  authConfig,
  billingConfig,
  aiConfig,
  mailConfig,
  envValidationSchema,
} from './config';
import { DatabaseModule } from './infrastructure/database/database.module';
import { RedisModule } from './infrastructure/redis';
import { CacheModule } from './infrastructure/cache';
import { QueueWorkerModule } from './infrastructure/queue';
import { MailModule } from './modules/mail/mail.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [databaseConfig, redisConfig, authConfig, billingConfig, aiConfig, mailConfig],
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: false },
    }),

    LoggerModule.forRoot({
      pinoHttp: {
        transport:
          process.env.NODE_ENV === 'development'
            ? { target: 'pino-pretty', options: { colorize: true } }
            : undefined,
        autoLogging: false,
      },
    }),

    DatabaseModule,
    TypeOrmModule.forFeature([Organization, User]),

    EventEmitterModule.forRoot({
      wildcard: true,
      delimiter: '.',
    }),

    RedisModule,
    CacheModule,
    MailModule,

    QueueWorkerModule,
  ],
})
export class WorkerModule {}
