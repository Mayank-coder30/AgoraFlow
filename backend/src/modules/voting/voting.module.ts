import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProposalVote } from './entities/proposal-vote.entity';
import { VotesRepository } from './repositories/votes.repository';
import { VotingService } from './services/voting.service';
import { VotingController } from './controllers/voting.controller';
import { ProposalsModule } from '../proposals/proposals.module';
import { OrganizationsModule } from '../organizations/organizations.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProposalVote]),
    forwardRef(() => ProposalsModule),
    forwardRef(() => OrganizationsModule),
  ],
  controllers: [VotingController],
  providers: [VotesRepository, VotingService],
  exports: [VotingService],
})
export class VotingModule {}
