import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { TokenService } from './token.service';
import { ErrorCodes } from '../../../shared/errors';

describe('TokenService', () => {
  let jwtService: { signAsync: jest.Mock };
  let configService: { get: jest.Mock };
  let refreshTokenRepository: {
    findValidByTokenHash: jest.Mock;
    findByTokenHash: jest.Mock;
    revokeByFamily: jest.Mock;
  };
  let service: TokenService;

  beforeEach(() => {
    jwtService = { signAsync: jest.fn() };
    configService = { get: jest.fn().mockReturnValue('7d') };
    refreshTokenRepository = {
      findValidByTokenHash: jest.fn(),
      findByTokenHash: jest.fn(),
      revokeByFamily: jest.fn(),
    };
    service = new TokenService(
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      refreshTokenRepository as any,
    );
  });

  it('revokes entire token family when a revoked refresh token is reused', async () => {
    refreshTokenRepository.findValidByTokenHash.mockResolvedValue(null);
    refreshTokenRepository.findByTokenHash.mockResolvedValue({
      id: 'tok-1',
      userId: 'user-1',
      familyId: 'fam-1',
      revokedAt: new Date(),
    });

    await expect(service.verifyRefreshToken('raw-token')).rejects.toMatchObject({
      code: ErrorCodes.REFRESH_TOKEN_INVALID,
      statusCode: 401,
    });
    expect(refreshTokenRepository.revokeByFamily).toHaveBeenCalledWith('fam-1');
  });

  it('returns token when valid and unrevoked', async () => {
    const valid = { id: 'tok-2', userId: 'user-1', familyId: 'fam-1' };
    refreshTokenRepository.findValidByTokenHash.mockResolvedValue(valid);

    await expect(service.verifyRefreshToken('raw-token')).resolves.toBe(valid);
    expect(refreshTokenRepository.revokeByFamily).not.toHaveBeenCalled();
  });
});
