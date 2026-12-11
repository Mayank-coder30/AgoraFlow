export enum Permission {
  // Organization & Access
  ORG_READ = 'org:read',
  ORG_UPDATE_SETTINGS = 'org:update_settings',
  ORG_MANAGE_MEMBERS = 'org:manage_members',
  ORG_INVITE_MEMBERS = 'org:invite_members',
  ORG_VIEW_INVITES = 'org:view_invites',
  ORG_MANAGE_SUBGROUPS = 'org:manage_subgroups',

  // Projects & Tasks
  PROJECT_CREATE = 'project:create',
  PROJECT_UPDATE = 'project:update',
  PROJECT_DELETE = 'project:delete',
  TASK_CREATE = 'task:create',
  TASK_UPDATE = 'task:update',
  TASK_DELETE = 'task:delete',

  // Proposals & Discussions
  PROPOSAL_CREATE = 'proposal:create',
  PROPOSAL_READ = 'proposal:read',
  PROPOSAL_UPDATE = 'proposal:update',
  PROPOSAL_MANAGE_STAGE = 'proposal:manage_stage',
  PROPOSAL_DELETE = 'proposal:delete',
  PROPOSAL_VOTE = 'proposal:vote',
  COMMENT_CREATE = 'comment:create',
  AI_TRIGGER = 'ai:trigger',

  // Activity & Billing
  ACTIVITY_VIEW = 'activity:view',
  BILLING_VIEW = 'billing:view',
  BILLING_MANAGE = 'billing:manage',
}
