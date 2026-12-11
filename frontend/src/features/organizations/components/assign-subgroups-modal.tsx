'use client';

import { useState, useEffect } from 'react';
import {
  useOrgSubgroups,
  useAssignMemberSubgroups,
} from '@/features/organizations/hooks/useOrganizations';
import type { Membership } from '@/types';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { useToast } from '@/components/toast';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';

interface AssignSubgroupsModalProps {
  member: Membership | null;
  onClose: () => void;
}

export function AssignSubgroupsModal({ member, onClose }: AssignSubgroupsModalProps) {
  const { data: subgroups, isLoading } = useOrgSubgroups();
  const assignSubgroups = useAssignMemberSubgroups();
  const toast = useToast();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (member) {
      setSelectedIds((member.subgroups ?? []).map((s) => s.id));
    }
  }, [member]);

  function toggleId(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSave() {
    if (!member) return;
    try {
      await assignSubgroups.mutateAsync({
        memberId: member.id,
        subgroupIds: selectedIds,
      });
      toast.success({ title: 'Member departments updated' });
      onClose();
    } catch (err) {
      toast.error({
        title: 'Could not update departments',
        description: err instanceof Error ? getErrorMessage(err) : 'Please try again.',
      });
    }
  }

  const memberName = member?.user
    ? `${member.user.firstName} ${member.user.lastName}`
    : member?.userId ?? 'Member';

  return (
    <Modal
      isOpen={!!member}
      onClose={onClose}
      title="Assign departments"
      description={`Select departments for ${memberName}.`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={assignSubgroups.isPending}>
            Save assignments
          </Button>
        </>
      }
    >
      {isLoading ? (
        <div className="space-y-2">
          <div className="h-10 animate-pulse rounded-lg bg-neutral-100" />
          <div className="h-10 animate-pulse rounded-lg bg-neutral-100" />
        </div>
      ) : !subgroups || subgroups.length === 0 ? (
        <p className="text-sm text-neutral-500">
          No departments have been created in this workspace yet. Add a department first.
        </p>
      ) : (
        <div className="space-y-2">
          {subgroups.map((sg) => {
            const checked = selectedIds.includes(sg.id);
            return (
              <label
                key={sg.id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                  checked
                    ? 'border-primary-300 bg-primary-50/50'
                    : 'border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleId(sg.id)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-neutral-900">{sg.name}</p>
                  {sg.description && (
                    <p className="text-xs text-neutral-500">{sg.description}</p>
                  )}
                </div>
              </label>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
