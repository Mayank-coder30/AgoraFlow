import { apiClient } from './client';
import { normalizeError } from './errors';
import type {
  AiEnqueueResponse,
  ApiResponse,
  CastVoteResponse,
  GovernanceEvent,
  PaginationParams,
  Proposal,
  ProposalAiSuggestionsResponse,
  ProposalComment,
  ProposalDetail,
  ProposalPriority,
  ProposalStage,
  ProposalVoteResponse,
  ProposalVotingResults,
  VoteType,
} from '@/types';

export interface CreateProposalPayload {
  title: string;
  description: string;
  problemStatement?: string;
  expectedBenefits?: string;
  priorityLevel?: ProposalPriority;
  estimatedCost?: string;
  estimatedImpact?: string;
  subgroupId?: string;
  stage?: ProposalStage.DRAFT | ProposalStage.SUBMITTED;
}

export interface UpdateProposalPayload {
  title?: string;
  description?: string;
  problemStatement?: string | null;
  expectedBenefits?: string | null;
  priorityLevel?: ProposalPriority;
  estimatedCost?: string | null;
  estimatedImpact?: string | null;
  subgroupId?: string | null;
}

export interface TransitionProposalPayload {
  stage: ProposalStage;
  votingEndsAt?: string;
  quorumPercentage?: number;
  approvalThreshold?: number;
  decisionNotes?: string;
}

export interface ListProposalsParams extends PaginationParams {
  stage?: ProposalStage;
  subgroupId?: string;
  priorityLevel?: ProposalPriority;
  search?: string;
  mine?: boolean;
}

export const proposalsApi = {
  create(payload: CreateProposalPayload) {
    return apiClient
      .post<ApiResponse<Proposal>>('/proposals', payload)
      .catch(normalizeError);
  },

  list(params?: ListProposalsParams) {
    return apiClient
      .get<ApiResponse<Proposal[]>>('/proposals', { params })
      .catch(normalizeError);
  },

  getById(id: string) {
    return apiClient
      .get<ApiResponse<ProposalDetail>>(`/proposals/${id}`)
      .catch(normalizeError);
  },

  update(id: string, payload: UpdateProposalPayload) {
    return apiClient
      .patch<ApiResponse<ProposalDetail>>(`/proposals/${id}`, payload)
      .catch(normalizeError);
  },

  transition(id: string, payload: TransitionProposalPayload) {
    return apiClient
      .post<ApiResponse<ProposalDetail>>(`/proposals/${id}/transition`, payload)
      .catch(normalizeError);
  },

  delete(id: string) {
    return apiClient
      .delete<ApiResponse<{ message: string }>>(`/proposals/${id}`)
      .catch(normalizeError);
  },

  getTimeline(id: string, params?: PaginationParams) {
    return apiClient
      .get<ApiResponse<GovernanceEvent[]>>(`/proposals/${id}/timeline`, {
        params,
      })
      .catch(normalizeError);
  },

  listComments(proposalId: string, params?: PaginationParams) {
    return apiClient
      .get<ApiResponse<ProposalComment[]>>(
        `/proposals/${proposalId}/comments`,
        { params },
      )
      .catch(normalizeError);
  },

  createComment(proposalId: string, content: string) {
    return apiClient
      .post<ApiResponse<ProposalComment>>(
        `/proposals/${proposalId}/comments`,
        { content },
      )
      .catch(normalizeError);
  },

  updateComment(proposalId: string, commentId: string, content: string) {
    return apiClient
      .patch<ApiResponse<ProposalComment>>(
        `/proposals/${proposalId}/comments/${commentId}`,
        { content },
      )
      .catch(normalizeError);
  },

  deleteComment(proposalId: string, commentId: string) {
    return apiClient
      .delete<ApiResponse<{ message: string }>>(
        `/proposals/${proposalId}/comments/${commentId}`,
      )
      .catch(normalizeError);
  },

  getVote(proposalId: string) {
    return apiClient
      .get<ApiResponse<ProposalVoteResponse>>(`/proposals/${proposalId}/vote`)
      .catch(normalizeError);
  },

  castVote(proposalId: string, voteType: VoteType) {
    return apiClient
      .post<ApiResponse<CastVoteResponse>>(`/proposals/${proposalId}/vote`, {
        voteType,
      })
      .catch(normalizeError);
  },

  getResults(proposalId: string) {
    return apiClient
      .get<ApiResponse<ProposalVotingResults>>(
        `/proposals/${proposalId}/results`,
      )
      .catch(normalizeError);
  },

  getAiSuggestions(proposalId: string) {
    return apiClient
      .get<ApiResponse<ProposalAiSuggestionsResponse>>(
        `/proposals/${proposalId}/ai/suggestions`,
      )
      .catch(normalizeError);
  },

  triggerAiAnalyze(proposalId: string) {
    return apiClient
      .post<ApiResponse<AiEnqueueResponse>>(`/proposals/${proposalId}/ai/analyze`)
      .catch(normalizeError);
  },

  triggerAiReadinessBrief(proposalId: string) {
    return apiClient
      .post<ApiResponse<AiEnqueueResponse>>(
        `/proposals/${proposalId}/ai/readiness-brief`,
      )
      .catch(normalizeError);
  },

  triggerAiProjectSuggestion(proposalId: string) {
    return apiClient
      .post<ApiResponse<AiEnqueueResponse>>(
        `/proposals/${proposalId}/ai/suggest-project`,
      )
      .catch(normalizeError);
  },

  dismissAiSuggestion(proposalId: string, suggestionId: string) {
    return apiClient
      .post<ApiResponse<{ message: string }>>(
        `/proposals/${proposalId}/ai/suggestions/${suggestionId}/dismiss`,
      )
      .catch(normalizeError);
  },

  convertToProject(
    proposalId: string,
    payload: {
      name: string;
      description?: string;
      suggestionId?: string;
      createMilestone?: boolean;
      milestoneTitle?: string;
      milestoneDueDate?: string;
      tasks: Array<{
        title: string;
        description?: string;
        priority?: string;
        assignedTo?: string;
        dueDate?: string;
        estimatedDaysFromStart?: number;
      }>;
    },
  ) {
    return apiClient
      .post<
        ApiResponse<{
          project: { id: string; name: string; description: string | null };
          milestone: { id: string; title: string } | null;
          tasks: Array<{ id: string; title: string }>;
        }>
      >(`/proposals/${proposalId}/convert-to-project`, payload)
      .catch(normalizeError);
  },
};
