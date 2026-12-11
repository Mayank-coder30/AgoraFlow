'use client';

import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  proposalsApi,
  type CreateProposalPayload,
  type ListProposalsParams,
  type TransitionProposalPayload,
  type UpdateProposalPayload,
} from '@/lib/api/proposals.api';
import type { VoteType } from '@/types';
import { getSocket, subscribeSocketChange } from '@/lib/socket';
import { useOrgWorkspaceContext } from '@/features/organizations/hooks/useOrgWorkspaceContext';

function normalizeParams(params?: ListProposalsParams): ListProposalsParams | undefined {
  if (!params) return undefined;
  return {
    ...params,
    search: params.search?.trim() || undefined,
  };
}

export const proposalKeys = {
  all: ['proposals'] as const,
  list: (params?: ListProposalsParams) =>
    ['proposals', 'list', normalizeParams(params)] as const,
  detail: (id: string) => ['proposals', 'detail', id] as const,
  comments: (id: string) => ['proposals', 'comments', id] as const,
  timeline: (id: string) => ['proposals', 'timeline', id] as const,
  vote: (id: string) => ['proposals', 'vote', id] as const,
  results: (id: string) => ['proposals', 'results', id] as const,
  ai: (id: string) => ['proposals', 'ai', id] as const,
};

export function useProposals(params?: ListProposalsParams) {
  const normalized = normalizeParams(params);
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: proposalKeys.list(normalized),
    queryFn: () => proposalsApi.list(normalized).then((r) => r.data),
    enabled: hasValidOrgContext,
  });
}

export function useProposal(id: string) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: proposalKeys.detail(id),
    queryFn: () => proposalsApi.getById(id).then((r) => r.data.data!),
    enabled: !!id && hasValidOrgContext,
  });
}

export function useProposalComments(proposalId: string, enabled = true) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: proposalKeys.comments(proposalId),
    queryFn: () =>
      proposalsApi.listComments(proposalId, { page: 1, limit: 100 }).then((r) => r.data),
    enabled: !!proposalId && hasValidOrgContext && enabled,
  });
}

export function useProposalTimeline(proposalId: string, enabled = true) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: proposalKeys.timeline(proposalId),
    queryFn: () =>
      proposalsApi.getTimeline(proposalId, { page: 1, limit: 50 }).then((r) => r.data),
    enabled: !!proposalId && hasValidOrgContext && enabled,
  });
}

export function useCreateProposal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateProposalPayload) => proposalsApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.all });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useUpdateProposal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateProposalPayload }) =>
      proposalsApi.update(id, payload),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.all });
      queryClient.invalidateQueries({ queryKey: proposalKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(id) });
    },
  });
}

export function useTransitionProposal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: TransitionProposalPayload }) =>
      proposalsApi.transition(id, payload),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.all });
      queryClient.invalidateQueries({ queryKey: proposalKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(id) });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useDeleteProposal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => proposalsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.all });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useCreateComment(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (content: string) => proposalsApi.createComment(proposalId, content),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.comments(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(proposalId) });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useUpdateComment(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ commentId, content }: { commentId: string; content: string }) =>
      proposalsApi.updateComment(proposalId, commentId, content),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.comments(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(proposalId) });
    },
  });
}

export function useDeleteComment(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (commentId: string) =>
      proposalsApi.deleteComment(proposalId, commentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.comments(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(proposalId) });
    },
  });
}

export function useProposalVote(proposalId: string, enabled = true) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: proposalKeys.vote(proposalId),
    queryFn: () => proposalsApi.getVote(proposalId).then((r) => r.data.data!),
    enabled: !!proposalId && hasValidOrgContext && enabled,
  });
}

export function useProposalResults(proposalId: string, enabled = true) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: proposalKeys.results(proposalId),
    queryFn: () => proposalsApi.getResults(proposalId).then((r) => r.data.data!),
    enabled: !!proposalId && hasValidOrgContext && enabled,
  });
}

export function useCastVote(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (voteType: VoteType) =>
      proposalsApi.castVote(proposalId, voteType),
    onSuccess: (res) => {
      const payload = res.data.data;
      if (payload) {
        queryClient.setQueryData(proposalKeys.results(proposalId), payload.results);
      }
      queryClient.invalidateQueries({ queryKey: proposalKeys.vote(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.results(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.detail(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(proposalId) });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useProposalAiSuggestions(proposalId: string, enabled = true) {
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  return useQuery({
    queryKey: proposalKeys.ai(proposalId),
    queryFn: () =>
      proposalsApi.getAiSuggestions(proposalId).then((r) => r.data.data!),
    enabled: !!proposalId && hasValidOrgContext && enabled,
  });
}

export function useTriggerProposalAnalyze(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => proposalsApi.triggerAiAnalyze(proposalId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.ai(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.detail(proposalId) });
    },
  });
}

export function useTriggerReadinessBrief(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => proposalsApi.triggerAiReadinessBrief(proposalId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.ai(proposalId) });
    },
  });
}

export function useTriggerProjectSuggestion(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => proposalsApi.triggerAiProjectSuggestion(proposalId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.ai(proposalId) });
    },
  });
}

export function useDismissAiSuggestion(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (suggestionId: string) =>
      proposalsApi.dismissAiSuggestion(proposalId, suggestionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.ai(proposalId) });
    },
  });
}

export function useConvertProposalToProject(proposalId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (
      payload: Parameters<typeof proposalsApi.convertToProject>[1],
    ) => proposalsApi.convertToProject(proposalId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: proposalKeys.all });
      queryClient.invalidateQueries({ queryKey: proposalKeys.detail(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.ai(proposalId) });
      queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(proposalId) });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
      queryClient.invalidateQueries({ queryKey: ['billing'] });
    },
  });
}

/** Joins `proposal:{proposalId}` Socket.IO room while viewing proposal detail. */
export function useProposalRoom(proposalId: string, orgId: string | null | undefined) {
  useEffect(() => {
    if (!proposalId || !orgId) return;

    const joinRoom = () => {
      const s = getSocket();
      if (s?.connected) {
        s.emit('join-proposal', { proposalId, orgId });
      }
    };

    let cleanupSocket: (() => void) | undefined;
    const unsubscribe = subscribeSocketChange((socket) => {
      cleanupSocket?.();
      cleanupSocket = undefined;
      if (!socket) return;

      if (socket.connected) {
        joinRoom();
      }
      socket.on('connect', joinRoom);
      cleanupSocket = () => {
        socket.off('connect', joinRoom);
        if (socket.connected) {
          socket.emit('leave-proposal', { proposalId });
        }
      };
    });

    return () => {
      cleanupSocket?.();
      unsubscribe();
    };
  }, [proposalId, orgId]);
}
