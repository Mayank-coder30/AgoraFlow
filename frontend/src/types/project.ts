export interface Project {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  sourceProposalId?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectProgress {
  totalTasks: number;
  todoTasks: number;
  inProgressTasks: number;
  doneTasks: number;
  overdueTasks: number;
  totalMilestones: number;
  completedMilestones: number;
  progressPercentage: number;
}

export interface ProjectMilestone {
  id: string;
  organizationId: string;
  projectId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  status: 'open' | 'completed';
  createdBy: string;
  totalTasks: number;
  completedTasks: number;
  progressPercentage: number;
  createdAt: string;
  updatedAt: string;
}
