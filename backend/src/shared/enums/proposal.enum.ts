export enum ProposalStage {
  DRAFT = 'draft',
  SUBMITTED = 'submitted',
  DISCUSSION = 'discussion',
  VOTING = 'voting',
  REVIEW = 'review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  IMPLEMENTED = 'implemented',
}

export enum ProposalPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum CommentSentiment {
  PENDING = 'pending',
  POSITIVE = 'positive',
  NEGATIVE = 'negative',
  NEUTRAL = 'neutral',
  UNCATEGORIZED = 'uncategorized',
}

export enum ProposalAiStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

export enum VoteType {
  YES = 'yes',
  NO = 'no',
  ABSTAIN = 'abstain',
}

export enum AiSuggestionType {
  PROJECT_BREAKDOWN = 'project_breakdown',
  READINESS_BRIEF = 'readiness_brief',
  DISCUSSION_DIGEST = 'discussion_digest',
}

export enum AiSuggestionStatus {
  PENDING_REVIEW = 'pending_review',
  ACCEPTED = 'accepted',
  DISMISSED = 'dismissed',
  SUPERSEDED = 'superseded',
  FAILED = 'failed',
}

export const PROPOSAL_CATEGORIES = [
  'Infrastructure',
  'Budget',
  'HR Policy',
  'Technology',
  'Events',
  'Community Guidelines',
  'Product',
  'Operations',
  'Other',
] as const;

export enum GovernanceEventType {
  PROPOSAL_CREATED = 'proposal_created',
  PROPOSAL_UPDATED = 'proposal_updated',
  STAGE_CHANGED = 'stage_changed',
  VOTE_CAST = 'vote_cast',
  VOTE_CHANGED = 'vote_changed',
  COMMENT_ADDED = 'comment_added',
  COMMENT_UPDATED = 'comment_updated',
  COMMENT_DELETED = 'comment_deleted',
  AI_ANALYSIS_COMPLETED = 'ai_analysis_completed',
  PROPOSAL_CONVERTED_TO_PROJECT = 'proposal_converted_to_project',
}

export const PROPOSAL_STAGE_TRANSITIONS: Record<ProposalStage, readonly ProposalStage[]> = {
  [ProposalStage.DRAFT]: [ProposalStage.SUBMITTED],
  [ProposalStage.SUBMITTED]: [ProposalStage.DISCUSSION, ProposalStage.REJECTED],
  [ProposalStage.DISCUSSION]: [ProposalStage.VOTING, ProposalStage.REJECTED],
  [ProposalStage.VOTING]: [ProposalStage.REVIEW],
  [ProposalStage.REVIEW]: [ProposalStage.APPROVED, ProposalStage.REJECTED],
  [ProposalStage.APPROVED]: [ProposalStage.IMPLEMENTED],
  [ProposalStage.REJECTED]: [],
  [ProposalStage.IMPLEMENTED]: [],
};
