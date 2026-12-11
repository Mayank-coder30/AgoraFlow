'use client';

import { useState } from 'react';
import { Layers } from 'lucide-react';
import {
  useOrgSubgroups,
  useCreateSubgroup,
  useUpdateSubgroup,
  useDeleteSubgroup,
} from '@/features/organizations/hooks/useOrganizations';
import type { OrganizationSubgroup } from '@/types';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { useToast } from '@/components/toast';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconPlus, IconEdit, IconTrash } from '@/components/icons';

interface SubgroupsSectionProps {
  canManage: boolean;
}

export function SubgroupsSection({ canManage }: SubgroupsSectionProps) {
  const { data: subgroups, isLoading, isError, refetch } = useOrgSubgroups();
  const createSubgroup = useCreateSubgroup();
  const updateSubgroup = useUpdateSubgroup();
  const deleteSubgroup = useDeleteSubgroup();
  const toast = useToast();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editing, setEditing] = useState<OrganizationSubgroup | null>(null);
  const [deleting, setDeleting] = useState<OrganizationSubgroup | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  function openCreate() {
    setName('');
    setDescription('');
    setFormError(null);
    setShowCreateModal(true);
  }

  function openEdit(subgroup: OrganizationSubgroup) {
    setName(subgroup.name);
    setDescription(subgroup.description ?? '');
    setFormError(null);
    setEditing(subgroup);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setFormError('Subgroup name must be at least 2 characters.');
      return;
    }
    try {
      await createSubgroup.mutateAsync({
        name: trimmed,
        description: description.trim() || undefined,
      });
      toast.success({ title: 'Department created', description: `"${trimmed}" is now available.` });
      setShowCreateModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? getErrorMessage(err) : 'Failed to create subgroup.');
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setFormError('Subgroup name must be at least 2 characters.');
      return;
    }
    try {
      await updateSubgroup.mutateAsync({
        id: editing.id,
        payload: {
          name: trimmed,
          description: description.trim(),
        },
      });
      toast.success({ title: 'Department updated' });
      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? getErrorMessage(err) : 'Failed to update subgroup.');
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    try {
      await deleteSubgroup.mutateAsync(deleting.id);
      toast.success({ title: 'Department deleted' });
      setDeleting(null);
    } catch (err) {
      toast.error({
        title: 'Could not delete department',
        description: err instanceof Error ? getErrorMessage(err) : 'Please try again.',
      });
    }
  }

  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-neutral-900">Departments & subgroups</h2>
          <p className="mt-0.5 text-sm text-neutral-500">
            Organize members into functional departments or teams for scoped access and governance.
          </p>
        </div>
        {canManage && (
          <Button
            variant="outline"
            size="sm"
            onClick={openCreate}
            leftIcon={<IconPlus className="h-4 w-4" />}
          >
            Add department
          </Button>
        )}
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
          ))}
        </div>
      )}

      {!isLoading && isError && <ErrorState onRetry={refetch} />}

      {!isLoading && !isError && (!subgroups || subgroups.length === 0) && (
        <EmptyState
          title="No departments yet"
          description={
            canManage
              ? 'Create departments like Engineering, Product, or Operations to group members.'
              : 'Administrators have not configured any departments yet.'
          }
          icon={<Layers className="h-6 w-6" />}
          action={canManage ? { label: 'Add department', onClick: openCreate } : undefined}
        />
      )}

      {!isLoading && !isError && subgroups && subgroups.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {subgroups.map((sg) => (
            <Card key={sg.id} className="flex flex-col justify-between rounded-2xl border-neutral-200/80 p-4 shadow-xs">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-neutral-900">{sg.name}</h3>
                  {canManage && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(sg)}
                        className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                        aria-label={`Edit ${sg.name}`}
                      >
                        <IconEdit className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(sg)}
                        className="rounded-lg p-1.5 text-neutral-400 hover:bg-danger-50 hover:text-danger-600"
                        aria-label={`Delete ${sg.name}`}
                      >
                        <IconTrash className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-neutral-500">
                  {sg.description || 'No description provided.'}
                </p>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Add department"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-subgroup-form"
              loading={createSubgroup.isPending}
              disabled={!name.trim()}
            >
              Create
            </Button>
          </>
        }
      >
        <form id="create-subgroup-form" onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-danger-200 bg-danger-50 px-3 py-2 text-xs text-danger-700">
              {formError}
            </div>
          )}
          <Input
            id="subgroup-name"
            label="Department name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFormError(null);
            }}
            placeholder="e.g. Engineering"
            required
            autoFocus
          />
          <Textarea
            id="subgroup-desc"
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe this department's responsibilities"
            rows={3}
          />
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal
        isOpen={!!editing}
        onClose={() => setEditing(null)}
        title="Edit department"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="edit-subgroup-form"
              loading={updateSubgroup.isPending}
              disabled={!name.trim()}
            >
              Save
            </Button>
          </>
        }
      >
        <form id="edit-subgroup-form" onSubmit={handleUpdate} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-danger-200 bg-danger-50 px-3 py-2 text-xs text-danger-700">
              {formError}
            </div>
          )}
          <Input
            id="edit-subgroup-name"
            label="Department name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFormError(null);
            }}
            required
            autoFocus
          />
          <Textarea
            id="edit-subgroup-desc"
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
        </form>
      </Modal>

      {/* Delete Modal */}
      <Modal
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete department"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleDelete} loading={deleteSubgroup.isPending}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-600">
          Are you sure you want to delete <strong>{deleting?.name}</strong>? Members assigned to this department will
          be unassigned from it.
        </p>
      </Modal>
    </section>
  );
}
