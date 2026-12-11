import type {
  AiSuggestionStatus,
  AiSuggestionType,
  CommentSentiment,
  ProposalPriority,
  ProposalStage,
  VoteType,
} from './enums';

export interface ProposalUserRef {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

export interface ProposalSubgroupRef {
  id: string;
  name: string;
}

export interface ProposalPermissions {
  canEdit: boolean;
  canManageStage: boolean;
  canDelete: boolean;
  canComment: boolean;
  canVote: boolean;
  allowedTransitions: ProposalStage[];
}

export interface Proposal {
  id: string;
  organizationId: string;
  subgroupId: string | null;
  subgroup?: ProposalSubgroupRef | null;
  creatorId: string;
  creator?: ProposalUserRef;
  title: string;
  description: string;
  problemStatement: string | null;
  expectedBenefits: string | null;
  priorityLevel: ProposalPriority;
  estimatedCost: string | null;
  estimatedImpact: string | null;
  stage: ProposalStage;
  votingStartsAt: string | null;
  votingEndsAt: string | null;
  quorumPercentage: number | null;
  approvalThreshold: number | null;
  decisionNotes: string | null;
  decidedBy: string | null;
  decider?: ProposalUserRef | null;
  decidedAt: string | null;
  aiSummary: string | null;
  aiCategory: string | null;
  aiStatus: string;
  linkedProject?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProposalDetail extends Proposal {
  permissions: ProposalPermissions;
}

export interface ProposalComment {
  id: string;
  organizationId: string;
  proposalId: string;
  authorId: string;
  author?: ProposalUserRef;
  content: string;
  sentiment: CommentSentiment;
  createdAt: string;
  updatedAt: string;
}

export interface GovernanceEvent {
  id: string;
  organizationId: string;
  proposalId: string;
  actorId: string | null;
  actor?: ProposalUserRef | null;
  eventType: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ProposalVoteResponse {
  voteType: VoteType | null;
  eligible: boolean;
  updatedAt: string | null;
}

export interface VoteTally {
  yes: number;
  no: number;
  abstain: number;
}

export type DecisionRecommendation =
  | 'no_votes'
  | 'quorum_not_met'
  | 'pass'
  | 'fail';

export interface ProposalVotingResults {
  proposalId: string;
  stage: ProposalStage;
  votingStartsAt: string | null;
  votingEndsAt: string | null;
  votes: VoteTally;
  totalVotes: number;
  decisiveVotes: number;
  eligibleVoters: number;
  turnoutPercent: number;
  quorumPercentage: number;
  quorumRequiredVotes: number;
  quorumMet: boolean;
  approvalThreshold: number;
  approvalPercent: number;
  recommendation: DecisionRecommendation;
}

export interface CastVoteResponse {
  voteType: VoteType;
  updatedAt: string;
  changed: boolean;
  results: ProposalVotingResults;
}

export interface ReadinessBriefPayload {
  executiveSummary: string;
  keyArgumentsFor: string[];
  keyConcerns: string[];
  openQuestions: string[];
  riskLevel: 'low' | 'medium' | 'high';
}

export interface SuggestedTaskItem {
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  estimatedDaysFromStart?: number;
}

export interface ProjectBreakdownPayload {
  projectName: string;
  projectDescription: string;
  suggestedTasks: SuggestedTaskItem[];
}

export interface ProposalAiSuggestion<T = Record<string, unknown>> {
  id: string;
  organizationId: string;
  proposalId: string;
  suggestionType: AiSuggestionType;
  payload: T;
  model: string;
  promptTokens: number;
  completionTokens: number;
  status: AiSuggestionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProposalAiSuggestionsResponse {
  proposalId: string;
  aiConfigured: boolean;
  aiStatus: string;
  aiSummary: string | null;
  aiCategory: string | null;
  readinessBrief: ProposalAiSuggestion<ReadinessBriefPayload> | null;
  projectBreakdown: ProposalAiSuggestion<ProjectBreakdownPayload> | null;
  quota: {
    used: number;
    limit: number;
  };
}

export interface AiEnqueueResponse {
  queued: boolean;
  jobType?: string;
}
