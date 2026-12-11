'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { analyticsApi } from '@/lib/api/analytics.api';
import { useOrgWorkspaceContext } from '@/features/organizations/hooks/useOrgWorkspaceContext';

export const analyticsKeys = {
  all: ['analytics'] as const,
  overview: (days: number) => ['analytics', 'overview', days] as const,
  projects: () => ['analytics', 'projects'] as const,
  governance: (days: number) => ['analytics', 'governance', days] as const,
  aiReport: () => ['analytics', 'ai-report'] as const,
};

export function useAnalyticsOverview(days = 14) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: analyticsKeys.overview(days),
    queryFn: () => analyticsApi.getOverview(days).then((r) => r.data.data!),
    enabled: hasValidOrgContext,
  });
}

export function useProjectAnalytics() {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: analyticsKeys.projects(),
    queryFn: () => analyticsApi.getProjects().then((r) => r.data.data!),
    enabled: hasValidOrgContext,
  });
}

export function useGovernanceAnalytics(days = 90) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: analyticsKeys.governance(days),
    queryFn: () => analyticsApi.getGovernance(days).then((r) => r.data.data!),
    enabled: hasValidOrgContext,
  });
}

export function useAnalyticsAiReport() {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: analyticsKeys.aiReport(),
    queryFn: () => analyticsApi.getLatestAiReport().then((r) => r.data.data!),
    enabled: hasValidOrgContext,
  });
}

export function useGenerateAiAnalyticsReport() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (days?: number) => analyticsApi.generateAiReport(days ?? 30),
    onSuccess: (res) => {
      if (res.data.data) {
        queryClient.setQueryData(analyticsKeys.aiReport(), res.data.data);
      }
      queryClient.invalidateQueries({ queryKey: analyticsKeys.all });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      queryClient.invalidateQueries({ queryKey: ['billing'] });
    },
  });
}
