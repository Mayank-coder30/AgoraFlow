import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProposalComment } from './entities/proposal-comment.entity';
import { CommentsRepository } from './repositories/comments.repository';
import { CommentsService } from './services/comments.service';
import { CommentsController } from './controllers/comments.controller';
import { ProposalsModule } from '../proposals/proposals.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProposalComment]),
    forwardRef(() => ProposalsModule),
  ],
  controllers: [CommentsController],
  providers: [CommentsRepository, CommentsService],
  exports: [CommentsService],
})
export class CommentsModule {}
