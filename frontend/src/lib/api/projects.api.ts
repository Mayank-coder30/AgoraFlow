import { apiClient } from './client';
import { normalizeError } from './errors';
import type {
  ApiResponse,
  Project,
  ProjectMilestone,
  ProjectProgress,
  PaginationParams,
} from '@/types';

export interface CreateProjectPayload {
  name: string;
  description?: string;
}

export type UpdateProjectPayload = Partial<CreateProjectPayload>;

export interface CreateMilestonePayload {
  title: string;
  description?: string;
  dueDate?: string;
}

export interface UpdateMilestonePayload extends Partial<CreateMilestonePayload> {
  status?: 'open' | 'completed';
}

export const projectsApi = {
  create(payload: CreateProjectPayload) {
    return apiClient
      .post<ApiResponse<Project>>('/projects', payload)
      .catch(normalizeError);
  },

  list(params?: PaginationParams) {
    return apiClient
      .get<ApiResponse<Project[]>>('/projects', { params })
      .catch(normalizeError);
  },

  getById(id: string) {
    return apiClient
      .get<ApiResponse<Project>>(`/projects/${id}`)
      .catch(normalizeError);
  },

  getProgress(id: string) {
    return apiClient
      .get<ApiResponse<ProjectProgress>>(`/projects/${id}/progress`)
      .catch(normalizeError);
  },

  listMilestones(projectId: string) {
    return apiClient
      .get<ApiResponse<ProjectMilestone[]>>(`/projects/${projectId}/milestones`)
      .catch(normalizeError);
  },

  createMilestone(projectId: string, payload: CreateMilestonePayload) {
    return apiClient
      .post<ApiResponse<ProjectMilestone>>(
        `/projects/${projectId}/milestones`,
        payload,
      )
      .catch(normalizeError);
  },

  updateMilestone(
    projectId: string,
    milestoneId: string,
    payload: UpdateMilestonePayload,
  ) {
    return apiClient
      .patch<ApiResponse<ProjectMilestone>>(
        `/projects/${projectId}/milestones/${milestoneId}`,
        payload,
      )
      .catch(normalizeError);
  },

  deleteMilestone(projectId: string, milestoneId: string) {
    return apiClient
      .delete<ApiResponse<void>>(`/projects/${projectId}/milestones/${milestoneId}`)
      .catch(normalizeError);
  },

  update(id: string, payload: UpdateProjectPayload) {
    return apiClient
      .patch<ApiResponse<Project>>(`/projects/${id}`, payload)
      .catch(normalizeError);
  },

  delete(id: string) {
    return apiClient
      .delete<ApiResponse<void>>(`/projects/${id}`)
      .catch(normalizeError);
  },
};
