import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectsModule } from '../projects/projects.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { UsersModule } from '../users/users.module';
import { TasksController } from './controllers/tasks.controller';
import { TasksService } from './services/tasks.service';
import { TasksRepository } from './repositories/tasks.repository';
import { TaskDependenciesRepository } from './repositories/task-dependencies.repository';
import { Task } from './entities/task.entity';
import { TaskDependency } from './entities/task-dependency.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Task, TaskDependency]),
    ProjectsModule,
    OrganizationsModule,
    UsersModule,
  ],
  controllers: [TasksController],
  providers: [TasksService, TasksRepository, TaskDependenciesRepository],
  exports: [TasksService],
})
export class TasksModule {}
