import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../../users/services/users.service';
import { ICacheService, CACHE_SERVICE } from '../../../infrastructure/cache';

const USER_CACHE_TTL = 300; // 5 minutes

interface CachedAuthUser {
  id: string;
  status: string;
  emailVerifiedAt: Date | string | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
    @Inject(CACHE_SERVICE) private readonly cacheService: ICacheService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: configService.getOrThrow<string>('auth.jwtSecret'),
      ignoreExpiration: false,
    });
  }

  async validate(payload: { sub: string }) {
    const cacheKey = `cache:user:${payload.sub}`;
    let user = await this.cacheService.get<CachedAuthUser>(cacheKey);

    if (!user) {
      const dbUser = await this.usersService.findById(payload.sub);
      if (dbUser) {
        const cachedUser: CachedAuthUser = {
          id: dbUser.id,
          status: dbUser.status,
          emailVerifiedAt: dbUser.emailVerifiedAt,
        };
        await this.cacheService.set(cacheKey, cachedUser, USER_CACHE_TTL);
        user = cachedUser;
      }
    }

    if (!user || user.status !== 'active' || !user.emailVerifiedAt) {
      throw new UnauthorizedException();
    }

    return { userId: user.id };
  }
}
