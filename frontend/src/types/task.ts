import { TaskStatus, TaskPriority } from './enums';

export interface Task {
  id: string;
  projectId: string;
  milestoneId?: string | null;
  organizationId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assignedTo: string | null;
  dueDate: string | null;
  incompleteBlockerCount?: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskFilters {
  search?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedTo?: string;
  milestoneId?: string;
  dueBefore?: string;
  dueAfter?: string;
  page?: number;
  limit?: number;
}

export interface DependencyTaskSummary {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  projectId: string;
}

export interface TaskDependenciesResponse {
  blockedBy: DependencyTaskSummary[];
  blocking: DependencyTaskSummary[];
}
