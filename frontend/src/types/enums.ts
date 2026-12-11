export enum TaskStatus {
  TODO = 'todo',
  IN_PROGRESS = 'in_progress',
  DONE = 'done',
}

export enum TaskPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  URGENT = 'urgent',
}

export enum Role {
  ADMIN = 'admin',
  MEMBER = 'member',
}

export enum Permission {
  ORG_READ = 'org:read',
  ORG_UPDATE_SETTINGS = 'org:update_settings',
  ORG_MANAGE_MEMBERS = 'org:manage_members',
  ORG_INVITE_MEMBERS = 'org:invite_members',
  ORG_VIEW_INVITES = 'org:view_invites',
  ORG_MANAGE_SUBGROUPS = 'org:manage_subgroups',
  PROJECT_CREATE = 'project:create',
  PROJECT_UPDATE = 'project:update',
  PROJECT_DELETE = 'project:delete',
  TASK_CREATE = 'task:create',
  TASK_UPDATE = 'task:update',
  TASK_DELETE = 'task:delete',
  PROPOSAL_CREATE = 'proposal:create',
  PROPOSAL_READ = 'proposal:read',
  PROPOSAL_UPDATE = 'proposal:update',
  PROPOSAL_MANAGE_STAGE = 'proposal:manage_stage',
  PROPOSAL_DELETE = 'proposal:delete',
  PROPOSAL_VOTE = 'proposal:vote',
  COMMENT_CREATE = 'comment:create',
  AI_TRIGGER = 'ai:trigger',
  ACTIVITY_VIEW = 'activity:view',
  BILLING_VIEW = 'billing:view',
  BILLING_MANAGE = 'billing:manage',
}

export enum EventType {
  USER_REGISTERED = 'user.registered',
  ORGANIZATION_CREATED = 'organization.created',
  ORGANIZATION_UPDATED = 'organization.updated',
  MEMBER_INVITED = 'member.invited',
  MEMBER_JOINED = 'member.joined',
  MEMBER_ROLE_UPDATED = 'member.role_updated',
  MEMBER_REMOVED = 'member.removed',
  MEMBER_SUBGROUPS_UPDATED = 'member.subgroups_updated',
  SUBGROUP_CREATED = 'subgroup.created',
  SUBGROUP_UPDATED = 'subgroup.updated',
  SUBGROUP_DELETED = 'subgroup.deleted',
  INVITE_CREATED = 'invite.created',
  INVITE_REVOKED = 'invite.revoked',
  PROJECT_CREATED = 'project.created',
  PROJECT_UPDATED = 'project.updated',
  PROJECT_DELETED = 'project.deleted',
  MILESTONE_CREATED = 'milestone.created',
  MILESTONE_UPDATED = 'milestone.updated',
  MILESTONE_DELETED = 'milestone.deleted',
  TASK_CREATED = 'task.created',
  TASK_UPDATED = 'task.updated',
  TASK_DELETED = 'task.deleted',
  TASK_DEPENDENCY_ADDED = 'task.dependency_added',
  TASK_DEPENDENCY_REMOVED = 'task.dependency_removed',
  PROPOSAL_CREATED = 'proposal.created',
  PROPOSAL_UPDATED = 'proposal.updated',
  PROPOSAL_STAGE_CHANGED = 'proposal.stage_changed',
  PROPOSAL_VOTING_CLOSED = 'proposal.voting_closed',
  PROPOSAL_IMPLEMENTED = 'proposal.implemented',
  PROPOSAL_DELETED = 'proposal.deleted',
  VOTE_CAST = 'vote.cast',
  VOTE_CHANGED = 'vote.changed',
  COMMENT_CREATED = 'comment.created',
  COMMENT_UPDATED = 'comment.updated',
  COMMENT_DELETED = 'comment.deleted',
  COMMENT_SENTIMENT_UPDATED = 'comment.sentiment_updated',
  AI_ANALYSIS_COMPLETED = 'ai.analysis_completed',
  AI_ANALYSIS_FAILED = 'ai.analysis_failed',
  AI_SUGGESTION_GENERATED = 'ai.suggestion_generated',
  ANALYTICS_REPORT_GENERATED = 'analytics.report_generated',
  ATTACHMENT_UPLOADED = 'attachment.uploaded',
  ATTACHMENT_DELETED = 'attachment.deleted',
  SUBSCRIPTION_CREATED = 'subscription.created',
  SUBSCRIPTION_UPDATED = 'subscription.updated',
  SUBSCRIPTION_CANCELED = 'subscription.canceled',
  INVOICE_PAID = 'invoice.paid',
  INVOICE_FAILED = 'invoice.failed',
  CHAT_MESSAGE_CREATED = 'chat.message_created',
  CHAT_ROOM_READ = 'chat.read',
  CHAT_ACCESS_REVOKED = 'chat.access_revoked',
  CHAT_ROOMS_UPDATED = 'chat.rooms_updated',
}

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
