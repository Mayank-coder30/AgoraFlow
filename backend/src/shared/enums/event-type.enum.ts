export enum EventType {
  // Auth
  USER_REGISTERED = 'user.registered',

  // Organizations
  ORGANIZATION_CREATED = 'organization.created',
  ORGANIZATION_UPDATED = 'organization.updated',

  // Members
  MEMBER_INVITED = 'member.invited',
  MEMBER_JOINED = 'member.joined',
  MEMBER_ROLE_UPDATED = 'member.role_updated',
  MEMBER_REMOVED = 'member.removed',
  MEMBER_SUBGROUPS_UPDATED = 'member.subgroups_updated',

  // Subgroups
  SUBGROUP_CREATED = 'subgroup.created',
  SUBGROUP_UPDATED = 'subgroup.updated',
  SUBGROUP_DELETED = 'subgroup.deleted',

  // Invites
  INVITE_CREATED = 'invite.created',
  INVITE_REVOKED = 'invite.revoked',

  // Projects
  PROJECT_CREATED = 'project.created',
  PROJECT_UPDATED = 'project.updated',
  PROJECT_DELETED = 'project.deleted',

  // Milestones
  MILESTONE_CREATED = 'milestone.created',
  MILESTONE_UPDATED = 'milestone.updated',
  MILESTONE_DELETED = 'milestone.deleted',

  // Tasks
  TASK_CREATED = 'task.created',
  TASK_UPDATED = 'task.updated',
  TASK_DELETED = 'task.deleted',
  TASK_DEPENDENCY_ADDED = 'task.dependency_added',
  TASK_DEPENDENCY_REMOVED = 'task.dependency_removed',

  // Proposals & Discussions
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

  // AI
  AI_ANALYSIS_COMPLETED = 'ai.analysis_completed',
  AI_ANALYSIS_FAILED = 'ai.analysis_failed',
  AI_SUGGESTION_GENERATED = 'ai.suggestion_generated',

  // Analytics
  ANALYTICS_REPORT_GENERATED = 'analytics.report_generated',

  // Attachments
  ATTACHMENT_UPLOADED = 'attachment.uploaded',
  ATTACHMENT_DELETED = 'attachment.deleted',

  // Billing / Subscriptions
  SUBSCRIPTION_CREATED = 'subscription.created',
  SUBSCRIPTION_UPDATED = 'subscription.updated',
  SUBSCRIPTION_CANCELED = 'subscription.canceled',
  INVOICE_PAID = 'invoice.paid',
  INVOICE_FAILED = 'invoice.failed',

  // Chat
  CHAT_MESSAGE_CREATED = 'chat.message_created',
  CHAT_ROOM_READ = 'chat.read',
  CHAT_ACCESS_REVOKED = 'chat.access_revoked',
  CHAT_ROOMS_UPDATED = 'chat.rooms_updated',
}
