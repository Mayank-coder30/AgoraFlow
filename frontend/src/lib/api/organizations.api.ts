import { apiClient } from './client';
import { normalizeError } from './errors';
import type {
  ApiResponse,
  Organization,
  OrganizationSubgroup,
  Membership,
  Role,
  PendingInvite,
  ShareInviteLink,
  OrgPermissionsResponse,
} from '@/types';

export interface CreateOrganizationPayload {
  name: string;
}

export interface UpdateOrgSettingsPayload {
  name?: string;
  description?: string;
  restrictVotingToSubgroup?: boolean;
  defaultQuorumPercentage?: number;
  defaultApprovalThreshold?: number;
}

export interface CreateInvitePayload {
  email: string;
  role?: Role;
}

export interface CreateShareInvitePayload {
  role?: Role;
  maxUses?: number;
  expiresInDays?: number;
}

export interface CreateSubgroupPayload {
  name: string;
  description?: string;
}

export interface UpdateSubgroupPayload {
  name?: string;
  description?: string;
}

export const organizationsApi = {
  create(payload: CreateOrganizationPayload) {
    return apiClient.post<ApiResponse<Organization>>('/organizations', payload)
      .catch(normalizeError);
  },

  list() {
    return apiClient.get<ApiResponse<Organization[]>>('/organizations')
      .catch(normalizeError);
  },

  switchOrg(organizationId: string) {
    return apiClient.post<ApiResponse<{ message: string; organizationId: string; role: Role }>>(
      '/organizations/switch',
      { organizationId },
    ).catch(normalizeError);
  },

  getCurrent() {
    return apiClient.get<ApiResponse<Organization>>('/organizations/current')
      .catch(normalizeError);
  },

  getMyPermissions() {
    return apiClient.get<ApiResponse<OrgPermissionsResponse>>('/organizations/my-permissions')
      .catch(normalizeError);
  },

  updateSettings(payload: UpdateOrgSettingsPayload) {
    return apiClient.patch<ApiResponse<Organization>>('/organizations/current/settings', payload)
      .catch(normalizeError);
  },

  getMembers() {
    return apiClient.get<ApiResponse<Membership[]>>('/organizations/members')
      .catch(normalizeError);
  },

  updateMemberRole(memberId: string, role: Role) {
    return apiClient.patch<ApiResponse<Membership>>(
      `/organizations/members/${memberId}/role`,
      { role },
    ).catch(normalizeError);
  },

  removeMember(memberId: string) {
    return apiClient.delete<ApiResponse<{ message: string }>>(
      `/organizations/members/${memberId}`,
    ).catch(normalizeError);
  },

  assignMemberSubgroups(memberId: string, subgroupIds: string[]) {
    return apiClient.patch<ApiResponse<{ memberId: string; subgroups: { id: string; name: string }[] }>>(
      `/organizations/members/${memberId}/subgroups`,
      { subgroupIds },
    ).catch(normalizeError);
  },

  listPendingInvites() {
    return apiClient.get<ApiResponse<PendingInvite[]>>('/organizations/invites')
      .catch(normalizeError);
  },

  createInvite(payload: CreateInvitePayload) {
    return apiClient.post<ApiResponse<{ emailSent: boolean }>>(
      '/organizations/invites',
      payload,
    ).catch(normalizeError);
  },

  createShareLink(payload?: CreateShareInvitePayload) {
    return apiClient.post<ApiResponse<ShareInviteLink>>(
      '/organizations/invites/share-link',
      payload ?? {},
    ).catch(normalizeError);
  },

  resendInvite(inviteId: string) {
    return apiClient.post<ApiResponse<{ emailSent: boolean }>>(
      `/organizations/invites/${inviteId}/resend`,
    ).catch(normalizeError);
  },

  revokeInvite(inviteId: string) {
    return apiClient.delete<ApiResponse<{ message: string }>>(
      `/organizations/invites/${inviteId}`,
    ).catch(normalizeError);
  },

  listSubgroups() {
    return apiClient.get<ApiResponse<OrganizationSubgroup[]>>('/organizations/subgroups')
      .catch(normalizeError);
  },

  createSubgroup(payload: CreateSubgroupPayload) {
    return apiClient.post<ApiResponse<OrganizationSubgroup>>(
      '/organizations/subgroups',
      payload,
    ).catch(normalizeError);
  },

  updateSubgroup(subgroupId: string, payload: UpdateSubgroupPayload) {
    return apiClient.patch<ApiResponse<OrganizationSubgroup>>(
      `/organizations/subgroups/${subgroupId}`,
      payload,
    ).catch(normalizeError);
  },

  deleteSubgroup(subgroupId: string) {
    return apiClient.delete<ApiResponse<{ message: string }>>(
      `/organizations/subgroups/${subgroupId}`,
    ).catch(normalizeError);
  },

  validateInvite(token: string) {
    return apiClient.get<ApiResponse<{ organizationName: string; email: string | null; role: string }>>(
      '/invitations/validate',
      { params: { token } },
    ).catch(normalizeError);
  },

  acceptInvite(token: string) {
    return apiClient.post<ApiResponse<Membership>>(
      '/invitations/accept',
      { token },
    ).catch(normalizeError);
  },
};
