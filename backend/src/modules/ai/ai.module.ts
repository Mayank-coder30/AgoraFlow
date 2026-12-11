import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProposalAiSuggestion } from './entities/proposal-ai-suggestion.entity';
import { AiSuggestionsRepository } from './repositories/ai-suggestions.repository';
import { AiPromptService } from './services/ai-prompt.service';
import { GeminiClientService } from './services/gemini-client.service';
import { AiOrchestratorService } from './services/ai-orchestrator.service';
import { AiListener } from './listeners/ai.listener';
import { AiController } from './controllers/ai.controller';
import { ProposalsModule } from '../proposals/proposals.module';
import { CommentsModule } from '../comments/comments.module';
import { VotingModule } from '../voting/voting.module';
import { ProjectsModule } from '../projects/projects.module';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProposalAiSuggestion]),
    forwardRef(() => ProposalsModule),
    forwardRef(() => CommentsModule),
    forwardRef(() => VotingModule),
    forwardRef(() => ProjectsModule),
    forwardRef(() => BillingModule),
  ],
  controllers: [AiController],
  providers: [
    AiSuggestionsRepository,
    AiPromptService,
    GeminiClientService,
    AiOrchestratorService,
    AiListener,
  ],
  exports: [AiOrchestratorService],
})
export class AiModule {}
