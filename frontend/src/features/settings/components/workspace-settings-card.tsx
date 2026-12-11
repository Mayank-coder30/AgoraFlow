'use client';

import { useState, useEffect } from 'react';
import type { Organization } from '@/types';
import { Permission, Role } from '@/types';
import { formatDate } from '@/lib/utils/dates';
import { getErrorMessage } from '@/lib/utils/error-messages';
import {
  useHasPermission,
  useUpdateOrgSettings,
} from '@/features/organizations/hooks/useOrganizations';
import { useToast } from '@/components/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { IconGlobe, IconUsers, IconCopy, IconCheck } from '@/components/icons';
import { SettingsSection } from './settings-section';

interface WorkspaceSettingsCardProps {
  organization: Organization;
  currentRole: Role | null;
  isActiveWorkspace: boolean;
}

export function WorkspaceSettingsCard({
  organization,
  currentRole,
  isActiveWorkspace,
}: WorkspaceSettingsCardProps) {
  const [copied, setCopied] = useState(false);
  const canUpdate = useHasPermission(Permission.ORG_UPDATE_SETTINGS) || currentRole === Role.ADMIN;
  const updateSettings = useUpdateOrgSettings();
  const toast = useToast();

  const [name, setName] = useState(organization.name);
  const [description, setDescription] = useState(organization.description ?? '');
  const [restrictVotingToSubgroup, setRestrictVotingToSubgroup] = useState(
    Boolean(organization.restrictVotingToSubgroup),
  );
  const [defaultQuorumPercentage, setDefaultQuorumPercentage] = useState(
    String(organization.defaultQuorumPercentage ?? 0),
  );
  const [defaultApprovalThreshold, setDefaultApprovalThreshold] = useState(
    String(organization.defaultApprovalThreshold ?? 50),
  );
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setName(organization.name);
    setDescription(organization.description ?? '');
    setRestrictVotingToSubgroup(Boolean(organization.restrictVotingToSubgroup));
    setDefaultQuorumPercentage(String(organization.defaultQuorumPercentage ?? 0));
    setDefaultApprovalThreshold(String(organization.defaultApprovalThreshold ?? 50));
  }, [organization]);

  function copyId() {
    void navigator.clipboard.writeText(organization.id);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const quorum = Number(defaultQuorumPercentage);
    const threshold = Number(defaultApprovalThreshold);

    if (trimmedName.length < 2) {
      setFormError('Workspace name must be at least 2 characters.');
      return;
    }
    if (!Number.isInteger(quorum) || quorum < 0 || quorum > 100) {
      setFormError('Default quorum percentage must be an integer between 0 and 100.');
      return;
    }
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > 100) {
      setFormError('Default approval threshold must be an integer between 1 and 100.');
      return;
    }

    try {
      await updateSettings.mutateAsync({
        name: trimmedName,
        description: description.trim(),
        restrictVotingToSubgroup,
        defaultQuorumPercentage: quorum,
        defaultApprovalThreshold: threshold,
      });
      toast.success({ title: 'Workspace settings saved' });
    } catch (err) {
      const msg = err instanceof Error ? getErrorMessage(err) : 'Failed to save workspace settings.';
      setFormError(msg);
      toast.error({ title: 'Save failed', description: msg });
    }
  }

  return (
    <SettingsSection
      title="Workspace"
      description="Organization profile, identifiers, and governance defaults."
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary-600 text-lg font-bold text-white shadow-soft">
          {organization.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-neutral-900">{organization.name}</h3>
            {isActiveWorkspace && (
              <Badge variant="success" className="text-[10px] uppercase tracking-wide">
                Active workspace
              </Badge>
            )}
          </div>

          <div className="grid gap-4 rounded-xl border border-neutral-100 bg-neutral-50/80 p-4 sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white shadow-xs">
                <IconGlobe className="h-4 w-4 text-neutral-500" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  Slug
                </p>
                <p className="mt-0.5 truncate font-mono text-sm text-neutral-900">{organization.slug}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white shadow-xs">
                <IconUsers className="h-4 w-4 text-neutral-500" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  Your role
                </p>
                <p className="mt-0.5 text-sm font-medium capitalize text-neutral-900">
                  {currentRole ?? '—'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-neutral-100 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                Organization ID
              </p>
              <p className="mt-0.5 break-all font-mono text-xs text-neutral-600">{organization.id}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="shrink-0"
              leftIcon={
                copied ? (
                  <IconCheck className="h-4 w-4 text-success-600" />
                ) : (
                  <IconCopy className="h-4 w-4" />
                )
              }
              onClick={copyId}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>

          {canUpdate ? (
            <form onSubmit={handleSave} className="space-y-4 border-t border-neutral-100 pt-4">
              {formError && (
                <div className="rounded-lg border border-danger-200 bg-danger-50 px-3 py-2 text-xs text-danger-700">
                  {formError}
                </div>
              )}

              <Input
                id="org-settings-name"
                label="Workspace name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />

              <Textarea
                id="org-settings-desc"
                label="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your organization or community"
                rows={2}
              />

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-neutral-200 bg-neutral-50/50 p-3.5">
                <input
                  type="checkbox"
                  checked={restrictVotingToSubgroup}
                  onChange={(e) => setRestrictVotingToSubgroup(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                />
                <div>
                  <p className="text-sm font-medium text-neutral-900">
                    Restrict subgroup-targeted voting to subgroup members
                  </p>
                  <p className="text-xs text-neutral-500">
                    When enabled, only members assigned to a department/subgroup can vote on its targeted items.
                  </p>
                </div>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="org-quorum"
                  label="Default quorum (%)"
                  type="number"
                  min={0}
                  max={100}
                  value={defaultQuorumPercentage}
                  onChange={(e) => setDefaultQuorumPercentage(e.target.value)}
                  hint="0 = no minimum quorum"
                />
                <Input
                  id="org-threshold"
                  label="Default approval threshold (%)"
                  type="number"
                  min={1}
                  max={100}
                  value={defaultApprovalThreshold}
                  onChange={(e) => setDefaultApprovalThreshold(e.target.value)}
                  hint="Percentage of Yes votes required"
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" size="sm" loading={updateSettings.isPending}>
                  Save workspace settings
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-1.5 border-t border-neutral-100 pt-3 text-xs text-neutral-500">
              {organization.description && <p className="text-neutral-700">{organization.description}</p>}
              <p>
                Subgroup voting restriction:{' '}
                <strong className="text-neutral-800">
                  {organization.restrictVotingToSubgroup ? 'Enabled' : 'Disabled'}
                </strong>{' '}
                · Quorum: <strong className="text-neutral-800">{organization.defaultQuorumPercentage ?? 0}%</strong>{' '}
                · Approval threshold:{' '}
                <strong className="text-neutral-800">{organization.defaultApprovalThreshold ?? 50}%</strong>
              </p>
              <p className="text-neutral-400">Only workspace administrators can modify these settings.</p>
            </div>
          )}

          <p className="text-[13px] text-neutral-500">
            Created {formatDate(organization.createdAt)}
            {organization.updatedAt !== organization.createdAt && (
              <> · Last updated {formatDate(organization.updatedAt)}</>
            )}
          </p>
        </div>
      </div>
    </SettingsSection>
  );
}
