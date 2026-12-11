import { ApiError } from '@/types';

const ERROR_MESSAGES: Record<string, string> = {
  // Auth
  INVALID_CREDENTIALS: 'Invalid email or password.',
  TOKEN_EXPIRED: 'Your session has expired. Please sign in again.',
  UNAUTHORIZED: 'You are not authorized to perform this action.',
  EMAIL_ALREADY_EXISTS: 'An account with this email already exists.',
  ACCOUNT_SUSPENDED: 'Your account has been suspended. Please contact support.',
  REFRESH_TOKEN_INVALID: 'Your session has expired. Please sign in again.',

  // Organizations
  ORG_NOT_FOUND: 'Organization not found.',
  ORG_SLUG_TAKEN: 'This organization name is already taken.',
  ALREADY_MEMBER: 'This user is already a member.',
  NOT_A_MEMBER: 'You are not a member of this organization.',
  INSUFFICIENT_ROLE: 'You don\u2019t have permission for this action.',
  INSUFFICIENT_PERMISSION: 'You don\u2019t have the required permission for this action.',
  LAST_ADMIN_CANNOT_BE_MODIFIED: 'An organization must always have at least one administrator.',
  SUBGROUP_NOT_FOUND: 'Department or subgroup not found.',
  SUBGROUP_NAME_TAKEN: 'A subgroup with this name already exists.',
  INVALID_SUBGROUP: 'One or more selected subgroups are invalid.',

  // Projects
  PROJECT_NOT_FOUND: 'This project no longer exists.',
  MILESTONE_NOT_FOUND: 'This milestone no longer exists.',

  // Tasks
  TASK_NOT_FOUND: 'This task no longer exists.',
  INVALID_ASSIGNEE: 'The selected assignee is not a member of this organization.',
  INVALID_TASK_DEPENDENCY: 'This task dependency is invalid or already exists.',
  TASK_DEPENDENCY_CYCLE: 'Adding this dependency would create a circular cycle between tasks.',
  TASK_BLOCKED_BY_DEPENDENCY: 'This task cannot be marked Done until all blocking tasks are completed.',

  // Proposals & Discussions
  PROPOSAL_NOT_FOUND: 'This proposal no longer exists or is unavailable.',
  COMMENT_NOT_FOUND: 'This comment no longer exists.',
  INVALID_STAGE_TRANSITION: 'This proposal cannot transition directly to that stage.',
  PROPOSAL_ALREADY_IMPLEMENTED: 'This proposal has already been converted into a project.',
  DISCUSSION_CLOSED: 'Comments are only open while a proposal is in Discussion or Voting.',
  SUBGROUP_ACCESS_DENIED: 'You do not have access to this subgroup proposal.',
  INVALID_VOTING_DEADLINE: 'Please provide a valid future date and time for the voting deadline.',
  VOTING_NOT_ACTIVE: 'Voting is not currently open for this proposal.',
  VOTING_DEADLINE_PASSED: 'Voting has closed because the deadline has passed.',
  VOTE_NOT_ELIGIBLE: 'You are not eligible to vote on this subgroup-restricted proposal.',
  AI_NOT_CONFIGURED: 'Gemini AI is not configured on the backend server yet.',
  AI_QUOTA_EXCEEDED: 'Your organization has reached its monthly AI analysis quota.',
  AI_SUGGESTION_NOT_FOUND: 'This AI suggestion no longer exists.',

  // Invites
  INVITE_NOT_FOUND: 'This invite link is invalid or has expired.',
  INVITE_EXPIRED: 'This invite has expired. Ask the admin to send a new one.',
  INVITE_ALREADY_USED: 'This invite has already been used.',
  INVITE_REVOKED: 'This invite has been revoked.',
  INVITE_LIMIT_REACHED: 'This invite link has reached its maximum number of uses.',

  // Billing
  PLAN_LIMIT_EXCEEDED: 'You\u2019ve reached the limit for your current plan.',
  FEATURE_NOT_AVAILABLE: 'This feature is not available on your current plan.',
  SUBSCRIPTION_INACTIVE: 'Your subscription is inactive.',
  BILLING_NOT_CONFIGURED: 'Stripe billing is not configured on the backend server yet.',

  // Attachments
  ATTACHMENT_NOT_FOUND: 'This attachment no longer exists.',
  ATTACHMENT_INVALID_TYPE: 'This file format is not permitted.',
  ATTACHMENT_TOO_LARGE: 'File size exceeds the 5 MB limit.',

  // Network
  TIMEOUT: 'The request timed out. Please try again.',
  NETWORK_ERROR: 'Unable to connect. Please check your internet connection.',

  // General
  VALIDATION_ERROR: 'Please check your input and try again.',
  INTERNAL_ERROR: 'Something went wrong on our end. Please try again later.',
};

export function getErrorMessage(error: Error): string {
  if (error instanceof ApiError) {
    return ERROR_MESSAGES[error.code] || error.message || 'Something went wrong.';
  }
  return error.message || 'Something went wrong. Please try again.';
}
