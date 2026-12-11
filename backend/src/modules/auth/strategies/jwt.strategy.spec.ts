import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  const configService = {
    getOrThrow: jest.fn().mockReturnValue('test-secret-key-at-least-32-chars'),
  } as unknown as ConfigService;

  let usersService: { findById: jest.Mock };
  let cacheService: { get: jest.Mock; set: jest.Mock };
  let strategy: JwtStrategy;

  beforeEach(() => {
    usersService = { findById: jest.fn() };
    cacheService = { get: jest.fn(), set: jest.fn() };
    strategy = new JwtStrategy(
      configService,
      usersService as any,
      cacheService as any,
    );
  });

  it('caches minimal user projection without passwordHash', async () => {
    cacheService.get.mockResolvedValue(null);
    usersService.findById.mockResolvedValue({
      id: 'user-1',
      status: 'active',
      emailVerifiedAt: new Date(),
      passwordHash: '$argon2id$secret',
    });

    const result = await strategy.validate({ sub: 'user-1' });

    expect(result).toEqual({ userId: 'user-1' });
    expect(cacheService.set).toHaveBeenCalledWith(
      'cache:user:user-1',
      expect.objectContaining({ id: 'user-1', status: 'active' }),
      300,
    );
    const cachedPayload = cacheService.set.mock.calls[0][1];
    expect(cachedPayload).not.toHaveProperty('passwordHash');
  });

  it('rejects unverified users', async () => {
    cacheService.get.mockResolvedValue({
      id: 'user-1',
      status: 'active',
      emailVerifiedAt: null,
    });

    await expect(strategy.validate({ sub: 'user-1' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects suspended users', async () => {
    cacheService.get.mockResolvedValue({
      id: 'user-1',
      status: 'suspended',
      emailVerifiedAt: new Date(),
    });

    await expect(strategy.validate({ sub: 'user-1' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
