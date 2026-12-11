import { INestApplicationContext, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { ServerOptions } from 'socket.io';

export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private adapterConstructor: ReturnType<typeof createAdapter> | null = null;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;

  constructor(
    appOrHttpServer: INestApplicationContext,
    private readonly configService: ConfigService,
  ) {
    super(appOrHttpServer);
  }

  async connectToRedis(): Promise<void> {
    try {
      const host = this.configService.get<string>('redis.host', 'localhost');
      const port = this.configService.get<number>('redis.port', 6379);
      const password = this.configService.get<string | undefined>(
        'redis.password',
      );
      const useTls = this.configService.get<boolean>('redis.tls', false);

      this.pubClient = new Redis({
        host,
        port,
        password: password || undefined,
        tls: useTls ? {} : undefined,
        lazyConnect: true,
        connectTimeout: 5_000,
        retryStrategy: (times: number) => Math.min(times * 200, 5_000),
      });
      this.subClient = this.pubClient.duplicate();

      await Promise.all([this.pubClient.connect(), this.subClient.connect()]);
      this.adapterConstructor = createAdapter(this.pubClient, this.subClient);
      this.logger.log('Socket.IO Redis Pub/Sub adapter connected');
    } catch (error: any) {
      this.logger.warn(
        `Redis Socket.IO adapter unavailable, falling back to in-memory adapter: ${error?.message}`,
      );
      await this.disconnect();
    }
  }

  createIOServer(port: number, options?: ServerOptions): any {
    const frontendUrl = this.configService.get<string>(
      'mail.frontendUrl',
      'http://localhost:3001',
    );
    const rawOrigins = this.configService.get<string>('CORS_ORIGINS', '');
    const allowedOrigins = rawOrigins
      ? rawOrigins
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean)
      : [frontendUrl];

    const server = super.createIOServer(port, {
      ...options,
      cors: {
        origin: allowedOrigins,
        credentials: true,
      },
    });

    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }

    return server;
  }

  async disconnect(): Promise<void> {
    await Promise.allSettled([
      this.pubClient?.quit(),
      this.subClient?.quit(),
    ]);
    this.pubClient = null;
    this.subClient = null;
  }
}
