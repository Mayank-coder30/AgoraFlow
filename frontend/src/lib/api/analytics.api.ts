import { apiClient } from './client';
import { normalizeError } from './errors';
import type {
  AnalyticsAiReportResponse,
  ApiResponse,
  GovernanceAnalytics,
  OverviewAnalytics,
  ProjectAnalyticsItem,
} from '@/types';

export const analyticsApi = {
  getOverview(days = 14) {
    return apiClient
      .get<ApiResponse<OverviewAnalytics>>('/analytics/overview', {
        params: { days },
      })
      .catch(normalizeError);
  },

  getProjects() {
    return apiClient
      .get<ApiResponse<ProjectAnalyticsItem[]>>('/analytics/projects')
      .catch(normalizeError);
  },

  getGovernance(days = 90) {
    return apiClient
      .get<ApiResponse<GovernanceAnalytics>>('/analytics/governance', {
        params: { days },
      })
      .catch(normalizeError);
  },

  getLatestAiReport() {
    return apiClient
      .get<ApiResponse<AnalyticsAiReportResponse>>('/analytics/ai-report')
      .catch(normalizeError);
  },

  generateAiReport(days = 30) {
    return apiClient
      .post<ApiResponse<AnalyticsAiReportResponse>>(
        '/analytics/ai-report',
        undefined,
        { params: { days } },
      )
      .catch(normalizeError);
  },
};
