import { HealthCheckError } from '@nestjs/terminus';
import { RedisHealthIndicator } from './redis.health-indicator';

describe('RedisHealthIndicator', () => {
  it('returns healthy status when Redis responds with PONG', async () => {
    const redis = { ping: jest.fn().mockResolvedValue('PONG') };
    const indicator = new RedisHealthIndicator(redis as any);

    await expect(indicator.isHealthy('redis')).resolves.toEqual({
      redis: { status: 'up' },
    });
  });

  it('throws HealthCheckError when Redis responds unexpectedly', async () => {
    const redis = { ping: jest.fn().mockResolvedValue('ERROR') };
    const indicator = new RedisHealthIndicator(redis as any);

    await expect(indicator.isHealthy('redis')).rejects.toBeInstanceOf(
      HealthCheckError,
    );
  });

  it('throws HealthCheckError when Redis ping rejects', async () => {
    const redis = {
      ping: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    };
    const indicator = new RedisHealthIndicator(redis as any);

    await expect(indicator.isHealthy('redis')).rejects.toBeInstanceOf(
      HealthCheckError,
    );
  });
});
