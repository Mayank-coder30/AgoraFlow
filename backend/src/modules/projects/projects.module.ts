import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectsController } from './controllers/projects.controller';
import { ProjectsService } from './services/projects.service';
import { MilestonesService } from './services/milestones.service';
import { ProjectsRepository } from './repositories/projects.repository';
import { MilestonesRepository } from './repositories/milestones.repository';
import { Project } from './entities/project.entity';
import { ProjectMilestone } from './entities/project-milestone.entity';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, ProjectMilestone]),
    forwardRef(() => BillingModule),
  ],
  controllers: [ProjectsController],
  providers: [
    ProjectsService,
    MilestonesService,
    ProjectsRepository,
    MilestonesRepository,
  ],
  exports: [ProjectsService, MilestonesService],
})
export class ProjectsModule {}
