import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Proposal } from './entities/proposal.entity';
import { GovernanceEvent } from './entities/governance-event.entity';
import { ProposalsRepository } from './repositories/proposals.repository';
import { GovernanceEventsRepository } from './repositories/governance-events.repository';
import { ProposalAccessService } from './services/proposal-access.service';
import { ProposalsService } from './services/proposals.service';
import { ProposalsController } from './controllers/proposals.controller';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ProjectsModule } from '../projects/projects.module';
import { TasksModule } from '../tasks/tasks.module';
import { AiModule } from '../ai/ai.module';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Proposal, GovernanceEvent]),
    forwardRef(() => OrganizationsModule),
    forwardRef(() => ProjectsModule),
    forwardRef(() => TasksModule),
    forwardRef(() => AiModule),
    forwardRef(() => BillingModule),
  ],
  controllers: [ProposalsController],
  providers: [
    ProposalsRepository,
    GovernanceEventsRepository,
    ProposalAccessService,
    ProposalsService,
  ],
  exports: [ProposalsService, ProposalAccessService],
})
export class ProposalsModule {}
