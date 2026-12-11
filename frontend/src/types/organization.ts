import { Permission, Role } from './enums';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  restrictVotingToSubgroup?: boolean;
  defaultQuorumPercentage?: number;
  defaultApprovalThreshold?: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationWithRole extends Organization {
  role: Role;
}

export interface OrganizationSubgroup {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubgroupRef {
  id: string;
  name: string;
}

export interface MemberUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
}

export interface Membership {
  id: string;
  userId: string;
  organizationId: string;
  role: Role;
  user?: MemberUser;
  subgroups?: SubgroupRef[];
  createdAt: string;
}

export interface Invite {
  id: string;
  organizationId: string;
  email: string | null;
  role: Role;
  maxUses?: number;
  usesCount?: number;
  expiresAt: string;
  usedAt: string | null;
  revokedAt?: string | null;
  createdBy: string;
  createdAt: string;
}

/** Active (unused, unexpired, unrevoked) invite returned from GET /organizations/invites */
export interface PendingInvite {
  id: string;
  email: string | null;
  role: string;
  maxUses?: number;
  usesCount?: number;
  isShareLink?: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface ShareInviteLink {
  id: string;
  token: string;
  role: string;
  maxUses: number;
  usesCount: number;
  expiresAt: string;
}

export interface OrgPermissionsResponse {
  organizationId: string;
  role: Role;
  permissions: Permission[];
}
