'use client';

import { useState } from 'react';
import { Link2 } from 'lucide-react';
import {
  useOrganizations,
  useCurrentOrganization,
  useSwitchOrganization,
  useOrgMembers,
  useCurrentOrgRole,
  useHasPermission,
  usePendingInvites,
  useResendInvite,
  useRevokeInvite,
  useUpdateMemberRole,
  useRemoveMember,
} from '@/features/organizations/hooks/useOrganizations';
import { useTasks } from '@/features/tasks/hooks/useTasks';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { CreateOrgModal } from '@/features/organizations/components/create-org-modal';
import { InviteMemberModal } from '@/features/organizations/components/invite-member-modal';
import { ShareInviteCard } from '@/features/organizations/components/share-invite-card';
import { SubgroupsSection } from '@/features/organizations/components/subgroups-section';
import { AssignSubgroupsModal } from '@/features/organizations/components/assign-subgroups-modal';
import { OrganizationOverviewCard } from '@/features/organizations/components/organization-overview-card';
import { Permission, Role, type Membership } from '@/types';
import { formatDate, formatRelative } from '@/lib/utils';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { useToast } from '@/components/toast';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import { PageSkeleton } from '@/components/ui/page-skeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { useAuthStore } from '@/store/auth.store';
import { organizationsApi } from '@/lib/api/organizations.api';
import { leaveOrgRoom, joinOrgRoom } from '@/lib/socket';
import {
  IconPlus,
  IconGlobe,
  IconUserPlus,
  IconMail,
} from '@/components/icons';

export default function OrganizationsPage() {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const toast = useToast();
  const { data: orgs, isLoading, isError, refetch } = useOrganizations();
  const { data: currentOrg } = useCurrentOrganization();
  const { data: members } = useOrgMembers();
  const { data: pendingInvites } = usePendingInvites();
  const { data: tasksData } = useTasks({ limit: 100 });
  const { data: projectsData } = useProjects({ limit: 100 });
  const switchOrg = useSwitchOrganization();
  const currentRole = useCurrentOrgRole();
  const canInvite = useHasPermission(Permission.ORG_INVITE_MEMBERS);
  const canManageMembers = useHasPermission(Permission.ORG_MANAGE_MEMBERS);
  const canManageSubgroups = useHasPermission(Permission.ORG_MANAGE_SUBGROUPS);
  const resendInvite = useResendInvite();
  const revokeInvite = useRevokeInvite();
  const updateMemberRole = useUpdateMemberRole();
  const removeMember = useRemoveMember();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [subgroupMember, setSubgroupMember] = useState<Membership | null>(null);
  const [removingMember, setRemovingMember] = useState<Membership | null>(null);

  const isAdmin = currentRole === Role.ADMIN || canManageMembers;
  const memberCount = members?.length ?? 0;
  const pendingCount = pendingInvites?.length ?? 0;
  const taskCount = tasksData?.meta?.total ?? tasksData?.data?.length ?? 0;
  const projectCount =
    projectsData?.meta?.total ?? projectsData?.data?.length ?? 0;

  const soloWorkspace =
    !!members &&
    members.length === 1 &&
    members[0]?.userId === currentUserId &&
    pendingCount === 0;

  async function handleRoleChange(memberId: string, role: Role) {
    try {
      await updateMemberRole.mutateAsync({ memberId, role });
      toast.success({ title: 'Member role updated' });
    } catch (err) {
      toast.error({
        title: 'Could not update role',
        description: err instanceof Error ? getErrorMessage(err) : 'Please try again.',
      });
    }
  }

  async function handleConfirmRemoveMember() {
    if (!removingMember) return;
    const isLeavingSelf = removingMember.userId === currentUserId;
    const leftOrgId = currentOrg?.id;
    try {
      await removeMember.mutateAsync(removingMember.id);
      if (isLeavingSelf && leftOrgId) {
        leaveOrgRoom(leftOrgId);
        const listRes = await organizationsApi.list().catch(() => null);
        const remaining = listRes?.data?.data ?? [];
        const nextOrgId = remaining[0]?.id ?? '';
        useAuthStore.getState().setCurrentOrganization(nextOrgId);
        if (nextOrgId) {
          joinOrgRoom(nextOrgId);
        }
      }
      toast.success({
        title: isLeavingSelf ? 'You left the organization' : 'Member removed',
      });
      setRemovingMember(null);
    } catch (err) {
      toast.error({
        title: 'Could not remove member',
        description: err instanceof Error ? getErrorMessage(err) : 'Please try again.',
      });
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    try {
      await revokeInvite.mutateAsync(inviteId);
      toast.success({ title: 'Invitation revoked' });
    } catch (err) {
      toast.error({
        title: 'Could not revoke invitation',
        description: err instanceof Error ? getErrorMessage(err) : 'Please try again.',
      });
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
            Organizations
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Switch workspaces, invite teammates, manage departments, and configure access.
          </p>
        </div>
        <Button onClick={() => setShowCreateModal(true)} leftIcon={<IconPlus className="h-4 w-4" />}>
          New organization
        </Button>
      </div>

      {isLoading && <PageSkeleton variant="cards" />}

      {!isLoading && isError && <ErrorState onRetry={refetch} />}

      {!isLoading && !isError && orgs && orgs.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {orgs.map((org) => {
            const isCurrent = org.id === currentOrg?.id;
            return (
              <OrganizationOverviewCard
                key={org.id}
                org={org}
                isCurrent={isCurrent}
                onSwitch={() => switchOrg.mutate(org.id)}
                switchPending={switchOrg.isPending}
                memberCount={isCurrent ? memberCount : undefined}
                projectCount={isCurrent ? projectCount : undefined}
                taskCount={isCurrent ? taskCount : undefined}
              />
            );
          })}
        </div>
      )}

      {!isLoading && !isError && orgs?.length === 0 && (
        <EmptyState
          title="No organizations yet"
          description="Create your first organization to start collaborating with your team."
          icon={<IconGlobe className="h-6 w-6" />}
          action={{ label: 'Create organization', onClick: () => setShowCreateModal(true) }}
        />
      )}

      {currentOrg && (
        <>
          {canInvite && <ShareInviteCard />}

          <SubgroupsSection canManage={canManageSubgroups || isAdmin} />

          <div className="mt-10">
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-neutral-900">Team members</h2>
                <p className="mt-0.5 text-sm text-neutral-500">
                  People with access to <span className="font-medium text-neutral-700">{currentOrg.name}</span>.{' '}
                  {memberCount > 0 && (
                    <>
                      {memberCount} member{memberCount !== 1 ? 's' : ''}
                      {pendingCount > 0
                        ? ` · ${pendingCount} pending invitation${pendingCount !== 1 ? 's' : ''}`
                        : ''}
                    </>
                  )}
                </p>
              </div>
              {canInvite && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowInviteModal(true)}
                  leftIcon={<IconUserPlus className="h-4 w-4" />}
                >
                  Invite member
                </Button>
              )}
            </div>

            {soloWorkspace && (
              <div className="mb-6 rounded-2xl border border-primary-100 bg-primary-50/40 px-5 py-5">
                <p className="text-sm font-semibold text-primary-900">You&apos;re the only member here</p>
                <p className="mt-1 text-sm text-primary-700/90">
                  Invite teammates by email or generate a shareable link to collaborate.
                </p>
                {canInvite && (
                  <Button
                    className="mt-4"
                    size="sm"
                    onClick={() => setShowInviteModal(true)}
                    leftIcon={<IconUserPlus className="h-4 w-4" />}
                  >
                    Invite member
                  </Button>
                )}
              </div>
            )}

            {memberCount === 0 && pendingCount === 0 ? (
              <p className="text-sm text-neutral-500">No members or pending invites yet.</p>
            ) : (
              <Card padding="none" className="overflow-hidden rounded-2xl border-neutral-200/80 shadow-xs">
                {pendingCount > 0 && (
                  <div className="border-b border-neutral-100 bg-neutral-50/50 px-5 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                      Pending invitations
                    </p>
                  </div>
                )}
                {pendingCount > 0 &&
                  pendingInvites!.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-col gap-3 border-b border-neutral-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning-50 text-warning-600 ring-1 ring-warning-200/60">
                          {inv.isShareLink ? <Link2 className="h-5 w-5" /> : <IconMail className="h-5 w-5" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-neutral-900">
                            {inv.email ?? 'Shareable invite link'}
                          </p>
                          <p className="text-xs text-neutral-500">
                            Created {formatRelative(inv.createdAt)} · Expires {formatDate(inv.expiresAt)}
                            {inv.isShareLink && inv.maxUses !== undefined && (
                              <> · {inv.usesCount ?? 0}/{inv.maxUses} uses</>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                        <Badge variant="warning">{inv.isShareLink ? 'Share link' : 'Pending'}</Badge>
                        <Badge variant={inv.role === Role.ADMIN ? 'admin' : 'member'}>{inv.role}</Badge>
                        {canInvite && inv.email && (
                          <Button
                            variant="secondary"
                            size="xs"
                            loading={resendInvite.isPending && resendInvite.variables === inv.id}
                            disabled={resendInvite.isPending && resendInvite.variables === inv.id}
                            onClick={() => resendInvite.mutate(inv.id)}
                            className="whitespace-nowrap"
                          >
                            Resend email
                          </Button>
                        )}
                        {canInvite && (
                          <Button
                            variant="ghost"
                            size="xs"
                            loading={revokeInvite.isPending && revokeInvite.variables === inv.id}
                            onClick={() => handleRevokeInvite(inv.id)}
                            className="text-danger-600 hover:bg-danger-50 hover:text-danger-700"
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}

                {members && members.length > 0 && (
                  <div className="border-b border-neutral-100 bg-neutral-50/50 px-5 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                      Members
                    </p>
                  </div>
                )}

                {members &&
                  members.map((member) => {
                    const isSelf = member.userId === currentUserId;
                    const memberSubgroups = member.subgroups ?? [];
                    return (
                      <div
                        key={member.id}
                        className="flex flex-col gap-3 border-b border-neutral-100 px-5 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <Avatar
                            firstName={member.user?.firstName}
                            lastName={member.user?.lastName}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-neutral-900">
                                {member.user
                                  ? `${member.user.firstName} ${member.user.lastName}`
                                  : member.userId}
                              </p>
                              {isSelf && (
                                <Badge variant="neutral" className="text-[10px]">
                                  You
                                </Badge>
                              )}
                            </div>
                            {member.user && (
                              <p className="text-xs text-neutral-500">{member.user.email}</p>
                            )}
                            <p className="mt-0.5 text-[11px] text-neutral-400">
                              Joined {formatDate(member.createdAt)}
                            </p>
                            {memberSubgroups.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {memberSubgroups.map((sg) => (
                                  <Badge key={sg.id} variant="neutral" className="text-[11px]">
                                    {sg.name}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Badge variant="neutral" className="font-normal capitalize">
                            {member.user?.status ?? 'active'}
                          </Badge>

                          {canManageMembers ? (
                            <div className="w-28">
                              <Select
                                value={member.role}
                                onChange={(val) => handleRoleChange(member.id, val as Role)}
                                options={[
                                  { value: Role.ADMIN, label: 'Admin' },
                                  { value: Role.MEMBER, label: 'Member' },
                                ]}
                              />
                            </div>
                          ) : (
                            <Badge variant={member.role === Role.ADMIN ? 'admin' : 'member'}>
                              {member.role}
                            </Badge>
                          )}

                          {canManageSubgroups && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="xs"
                              onClick={() => setSubgroupMember(member)}
                            >
                              Departments
                            </Button>
                          )}

                          {(canManageMembers || isSelf) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setRemovingMember(member)}
                              className="text-danger-600 hover:bg-danger-50 hover:text-danger-700"
                            >
                              {isSelf ? 'Leave' : 'Remove'}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </Card>
            )}
          </div>
        </>
      )}

      <CreateOrgModal isOpen={showCreateModal} onClose={() => setShowCreateModal(false)} />
      <InviteMemberModal isOpen={showInviteModal} onClose={() => setShowInviteModal(false)} />
      <AssignSubgroupsModal member={subgroupMember} onClose={() => setSubgroupMember(null)} />

      <Modal
        isOpen={!!removingMember}
        onClose={() => setRemovingMember(null)}
        title={removingMember?.userId === currentUserId ? 'Leave organization' : 'Remove member'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemovingMember(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleConfirmRemoveMember}
              loading={removeMember.isPending}
            >
              {removingMember?.userId === currentUserId ? 'Leave' : 'Remove'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-600">
          {removingMember?.userId === currentUserId ? (
            <>
              Are you sure you want to leave <strong>{currentOrg?.name}</strong>? You will lose access to its
              projects and tasks until re-invited.
            </>
          ) : (
            <>
              Are you sure you want to remove{' '}
              <strong>
                {removingMember?.user
                  ? `${removingMember.user.firstName} ${removingMember.user.lastName}`
                  : removingMember?.userId}
              </strong>{' '}
              from <strong>{currentOrg?.name}</strong>?
            </>
          )}
        </p>
      </Modal>
    </div>
  );
}
