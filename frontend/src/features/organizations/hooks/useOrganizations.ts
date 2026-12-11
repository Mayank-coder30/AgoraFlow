'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  organizationsApi,
  type CreateOrganizationPayload,
  type CreateInvitePayload,
  type CreateShareInvitePayload,
  type UpdateOrgSettingsPayload,
  type CreateSubgroupPayload,
  type UpdateSubgroupPayload,
} from '@/lib/api/organizations.api';
import { useAuthStore } from '@/store/auth.store';
import { computeOrgWorkspaceGate } from '@/features/organizations/lib/org-workspace-gate';
import { leaveOrgRoom, joinOrgRoom } from '@/lib/socket';
import type {
  OrganizationWithRole,
  Membership,
  OrganizationSubgroup,
  Permission,
  Role,
  PendingInvite,
} from '@/types';

export const orgKeys = {
  all: ['organizations'] as const,
  current: ['organizations', 'current'] as const,
  permissions: ['organizations', 'permissions'] as const,
  members: ['organizations', 'members'] as const,
  invites: ['organizations', 'invites'] as const,
  subgroups: ['organizations', 'subgroups'] as const,
};

export function useOrganizations() {
  return useQuery({
    queryKey: orgKeys.all,
    queryFn: () => organizationsApi.list().then((r) => r.data.data! as OrganizationWithRole[]),
  });
}

export function useCurrentOrganization() {
  return useQuery({
    queryKey: orgKeys.current,
    queryFn: () => organizationsApi.getCurrent().then((r) => r.data.data!),
  });
}

export function useOrgPermissions() {
  const currentOrganizationId = useAuthStore((s) => s.currentOrganizationId);
  const { data: orgs, isSuccess } = useOrganizations();
  const gate = computeOrgWorkspaceGate(orgs, isSuccess, currentOrganizationId);

  return useQuery({
    queryKey: orgKeys.permissions,
    queryFn: () => organizationsApi.getMyPermissions().then((r) => r.data.data!),
    enabled: gate,
  });
}

export function useHasPermission(permission: Permission): boolean {
  const { data } = useOrgPermissions();
  return data?.permissions?.includes(permission) ?? false;
}

export function useOrgMembers() {
  const currentOrganizationId = useAuthStore((s) => s.currentOrganizationId);
  const { data: orgs, isSuccess } = useOrganizations();
  const gate = computeOrgWorkspaceGate(orgs, isSuccess, currentOrganizationId);

  return useQuery({
    queryKey: orgKeys.members,
    queryFn: () => organizationsApi.getMembers().then((r) => r.data.data! as Membership[]),
    enabled: gate,
  });
}

export function usePendingInvites() {
  const currentOrganizationId = useAuthStore((s) => s.currentOrganizationId);
  const { data: orgs, isSuccess } = useOrganizations();
  const gate = computeOrgWorkspaceGate(orgs, isSuccess, currentOrganizationId);

  return useQuery({
    queryKey: orgKeys.invites,
    queryFn: () =>
      organizationsApi.listPendingInvites().then((r) => r.data.data! as PendingInvite[]),
    enabled: gate,
  });
}

export function useOrgSubgroups() {
  const currentOrganizationId = useAuthStore((s) => s.currentOrganizationId);
  const { data: orgs, isSuccess } = useOrganizations();
  const gate = computeOrgWorkspaceGate(orgs, isSuccess, currentOrganizationId);

  return useQuery({
    queryKey: orgKeys.subgroups,
    queryFn: () =>
      organizationsApi.listSubgroups().then((r) => r.data.data! as OrganizationSubgroup[]),
    enabled: gate,
  });
}

export function useCurrentOrgRole(): Role | null {
  const currentOrganizationId = useAuthStore((s) => s.currentOrganizationId);
  const { data: orgs } = useOrganizations();

  if (!orgs || !currentOrganizationId) return null;
  const current = orgs.find((o) => o.id === currentOrganizationId);
  return current?.role ?? null;
}

export function useCreateOrganization() {
  const queryClient = useQueryClient();
  const { currentOrganizationId, setCurrentOrganization } = useAuthStore();

  return useMutation({
    mutationFn: (payload: CreateOrganizationPayload) =>
      organizationsApi.create(payload),
    onSuccess: (res) => {
      const createdOrg = res.data.data;
      if (createdOrg?.id) {
        if (currentOrganizationId) {
          leaveOrgRoom(currentOrganizationId);
        }
        setCurrentOrganization(createdOrg.id);
        joinOrgRoom(createdOrg.id);
      }
      queryClient.invalidateQueries({ queryKey: orgKeys.all });
      queryClient.invalidateQueries({ queryKey: orgKeys.current });
      queryClient.invalidateQueries({ queryKey: orgKeys.permissions });
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
      queryClient.invalidateQueries({ queryKey: orgKeys.invites });
      queryClient.invalidateQueries({ queryKey: orgKeys.subgroups });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useSwitchOrganization() {
  const queryClient = useQueryClient();
  const { currentOrganizationId, setCurrentOrganization } = useAuthStore();

  return useMutation({
    mutationFn: (orgId: string) => organizationsApi.switchOrg(orgId),
    onSuccess: (_, orgId) => {
      if (currentOrganizationId) {
        leaveOrgRoom(currentOrganizationId);
      }
      setCurrentOrganization(orgId);
      joinOrgRoom(orgId);

      queryClient.invalidateQueries({ queryKey: orgKeys.all });
      queryClient.invalidateQueries({ queryKey: orgKeys.current });
      queryClient.invalidateQueries({ queryKey: orgKeys.permissions });
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
      queryClient.invalidateQueries({ queryKey: orgKeys.invites });
      queryClient.invalidateQueries({ queryKey: orgKeys.subgroups });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useUpdateOrgSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpdateOrgSettingsPayload) =>
      organizationsApi.updateSettings(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.all });
      queryClient.invalidateQueries({ queryKey: orgKeys.current });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useUpdateMemberRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: Role }) =>
      organizationsApi.updateMemberRole(memberId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
      queryClient.invalidateQueries({ queryKey: orgKeys.permissions });
      queryClient.invalidateQueries({ queryKey: orgKeys.all });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useRemoveMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (memberId: string) => organizationsApi.removeMember(memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
      queryClient.invalidateQueries({ queryKey: orgKeys.all });
      queryClient.invalidateQueries({ queryKey: orgKeys.current });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useAssignMemberSubgroups() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ memberId, subgroupIds }: { memberId: string; subgroupIds: string[] }) =>
      organizationsApi.assignMemberSubgroups(memberId, subgroupIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useCreateInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateInvitePayload) =>
      organizationsApi.createInvite(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.invites });
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
    },
  });
}

export function useCreateShareLink() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload?: CreateShareInvitePayload) =>
      organizationsApi.createShareLink(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.invites });
    },
  });
}

export function useResendInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (inviteId: string) => organizationsApi.resendInvite(inviteId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.invites });
    },
  });
}

export function useRevokeInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (inviteId: string) => organizationsApi.revokeInvite(inviteId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.invites });
    },
  });
}

export function useCreateSubgroup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateSubgroupPayload) =>
      organizationsApi.createSubgroup(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.subgroups });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useUpdateSubgroup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateSubgroupPayload }) =>
      organizationsApi.updateSubgroup(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.subgroups });
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useDeleteSubgroup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (subgroupId: string) =>
      organizationsApi.deleteSubgroup(subgroupId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.subgroups });
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useAcceptInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (token: string) => organizationsApi.acceptInvite(token),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orgKeys.all });
      queryClient.invalidateQueries({ queryKey: orgKeys.current });
      queryClient.invalidateQueries({ queryKey: orgKeys.permissions });
      queryClient.invalidateQueries({ queryKey: orgKeys.members });
      queryClient.invalidateQueries({ queryKey: orgKeys.invites });
      queryClient.invalidateQueries({ queryKey: orgKeys.subgroups });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}
