import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { VotingController } from './controllers/voting.controller';
import { VotingService } from './services/voting.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OrgMembershipGuard } from '../../common/guards/org-membership.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { MembershipsService } from '../organizations/services/memberships.service';
import { UsersService } from '../users/services/users.service';
import { CACHE_SERVICE } from '../../infrastructure/cache';
import { AppExceptionFilter } from '../../common/filters/app-exception.filter';
import { ResponseTransformInterceptor } from '../../common/interceptors/response-transform.interceptor';
import { API_PREFIX } from '../../shared/constants';
import { AppError } from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';
import { ProposalStage, Role, VoteType } from '../../shared/enums';

describe('Voting HTTP Access & Validation (Integration)', () => {
  const JWT_SECRET = 'voting-integration-secret-32-chars!!';
  const ORG_A = '11111111-1111-4111-8111-111111111111';
  const ORG_B = '22222222-2222-4222-8222-222222222222';
  const PROPOSAL_ID = '33333333-3333-4333-8333-333333333333';
  const MEMBER_USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;
  let currentVote: VoteType | null = null;

  const votingServiceMock = {
    getUserVote: jest.fn(async () => ({
      voteType: currentVote,
      eligible: true,
      updatedAt: currentVote ? new Date().toISOString() : null,
    })),
    castVote: jest.fn(
      async (
        _proposalId: string,
        _orgId: string,
        userId: string,
        _role: string,
        dto: { voteType: VoteType },
      ) => {
        if (userId !== MEMBER_USER) {
          throw new AppError(
            ErrorCodes.VOTE_NOT_ELIGIBLE,
            'Not eligible to vote',
            403,
          );
        }
        const changed = currentVote !== null;
        currentVote = dto.voteType;
        return {
          voteType: currentVote,
          changed,
          updatedAt: new Date().toISOString(),
          results: {
            proposalId: PROPOSAL_ID,
            stage: ProposalStage.VOTING,
            votes: { yes: currentVote === VoteType.YES ? 1 : 0, no: 0, abstain: 0 },
            totalVotes: 1,
            decisiveVotes: currentVote === VoteType.YES ? 1 : 0,
            eligibleVoters: 2,
            turnoutPercent: 50,
            quorumPercentage: 50,
            quorumRequiredVotes: 1,
            quorumMet: true,
            approvalThreshold: 50,
            approvalPercent: currentVote === VoteType.YES ? 100 : 0,
            recommendation: 'pass',
          },
        };
      },
    ),
    getResults: jest.fn(async () => ({
      proposalId: PROPOSAL_ID,
      stage: ProposalStage.VOTING,
      votes: { yes: 1, no: 0, abstain: 0 },
      totalVotes: 1,
      decisiveVotes: 1,
      eligibleVoters: 2,
      turnoutPercent: 50,
      quorumPercentage: 50,
      quorumRequiredVotes: 1,
      quorumMet: true,
      approvalThreshold: 50,
      approvalPercent: 100,
      recommendation: 'pass',
    })),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [VotingController],
      providers: [
        Reflector,
        JwtStrategy,
        { provide: ConfigService, useValue: { getOrThrow: () => JWT_SECRET } },
        {
          provide: CACHE_SERVICE,
          useValue: {
            get: jest.fn(async () => null),
            set: jest.fn(async () => undefined),
          },
        },
        {
          provide: UsersService,
          useValue: {
            findById: jest.fn(async (id: string) => ({
              id,
              status: 'active',
              emailVerifiedAt: new Date(),
            })),
          },
        },
        {
          provide: MembershipsService,
          useValue: {
            getMembership: jest.fn(async (userId: string, orgId: string) =>
              orgId === ORG_A && userId === MEMBER_USER
                ? { id: 'm1', role: Role.MEMBER }
                : null,
            ),
          },
        },
        { provide: VotingService, useValue: votingServiceMock },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: OrgMembershipGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(API_PREFIX);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    app.useGlobalInterceptors(new ResponseTransformInterceptor());
    await app.init();
    await app.listen(0);
    baseUrl = await app.getUrl();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    const server = app.getHttpServer();
    server?.closeAllConnections?.();
    await app.close();
  });

  function bearer(userId: string): string {
    return `Bearer ${jwtService.sign({ sub: userId, email: `${userId}@test.local` })}`;
  }

  it('rejects cross-organization voting access', async () => {
    const res = await fetch(`${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/results`, {
      headers: {
        Authorization: bearer(MEMBER_USER),
        'x-organization-id': ORG_B,
      },
    });
    expect(res.status).toBe(403);
  });

  it('validates voteType DTO and records vote + results', async () => {
    const invalid = await fetch(`${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/vote`, {
      method: 'POST',
      headers: {
        Authorization: bearer(MEMBER_USER),
        'x-organization-id': ORG_A,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ voteType: 'invalid_choice' }),
    });
    expect(invalid.status).toBe(400);

    const cast = await fetch(`${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/vote`, {
      method: 'POST',
      headers: {
        Authorization: bearer(MEMBER_USER),
        'x-organization-id': ORG_A,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ voteType: VoteType.YES }),
    });
    expect(cast.status).toBe(201);
    const castBody = await cast.json();
    expect(castBody.data.voteType).toBe(VoteType.YES);
    expect(castBody.data.results.quorumMet).toBe(true);

    const resultsRes = await fetch(
      `${baseUrl}/api/v1/proposals/${PROPOSAL_ID}/results`,
      {
        headers: {
          Authorization: bearer(MEMBER_USER),
          'x-organization-id': ORG_A,
        },
      },
    );
    expect(resultsRes.status).toBe(200);
    const resultsBody = await resultsRes.json();
    expect(resultsBody.data.votes.yes).toBe(1);
  });
});
