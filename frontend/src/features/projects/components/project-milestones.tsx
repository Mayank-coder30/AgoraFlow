'use client';

import { useState } from 'react';
import {
  useCreateMilestone,
  useDeleteMilestone,
  useProjectMilestones,
  useProjectProgress,
  useUpdateMilestone,
} from '@/features/projects/hooks/useProjects';
import { useHasPermission } from '@/features/organizations/hooks/useOrganizations';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { Permission, type ProjectMilestone } from '@/types';

export function ProjectMilestones({
  projectId,
  selectedMilestoneId,
  onSelectMilestone,
}: {
  projectId: string;
  selectedMilestoneId: string;
  onSelectMilestone: (milestoneId: string) => void;
}) {
  const toast = useToast();
  const canManage = useHasPermission(Permission.PROJECT_UPDATE);

  const { data: progress } = useProjectProgress(projectId);
  const { data: milestones, isLoading, isError, refetch } =
    useProjectMilestones(projectId);
  const createMilestone = useCreateMilestone(projectId);
  const updateMilestone = useUpdateMilestone(projectId);
  const deleteMilestone = useDeleteMilestone(projectId);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ProjectMilestone | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');

  function openCreate() {
    setEditing(null);
    setTitle('');
    setDescription('');
    setDueDate('');
    setShowModal(true);
  }

  function openEdit(m: ProjectMilestone) {
    setEditing(m);
    setTitle(m.title);
    setDescription(m.description ?? '');
    setDueDate(m.dueDate ? m.dueDate.slice(0, 10) : '');
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    try {
      if (editing) {
        await updateMilestone.mutateAsync({
          milestoneId: editing.id,
          payload: {
            title: trimmed,
            description: description.trim() || undefined,
            dueDate: dueDate || undefined,
          },
        });
        toast.success({ title: 'Milestone updated' });
      } else {
        await createMilestone.mutateAsync({
          title: trimmed,
          description: description.trim() || undefined,
          dueDate: dueDate || undefined,
        });
        toast.success({ title: 'Milestone created' });
      }
      setShowModal(false);
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleToggleStatus(m: ProjectMilestone) {
    const nextStatus = m.status === 'completed' ? 'open' : 'completed';
    try {
      await updateMilestone.mutateAsync({
        milestoneId: m.id,
        payload: { status: nextStatus },
      });
      toast.success({
        title:
          nextStatus === 'completed'
            ? 'Milestone marked completed'
            : 'Milestone reopened',
      });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleDelete(m: ProjectMilestone) {
    try {
      await deleteMilestone.mutateAsync(m.id);
      if (selectedMilestoneId === m.id) {
        onSelectMilestone('');
      }
      toast.success({ title: 'Milestone deleted' });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  return (
    <div className="mb-6 space-y-4">
      {/* Progress Overview Bar */}
      {progress && (
        <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Execution Progress
              </h2>
              <p className="mt-0.5 text-sm font-semibold text-neutral-900">
                {progress.doneTasks} of {progress.totalTasks} tasks completed (
                {progress.progressPercentage}%)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600">
              <span>To Do: {progress.todoTasks}</span>
              <span>In Progress: {progress.inProgressTasks}</span>
              <span>Done: {progress.doneTasks}</span>
              {progress.overdueTasks > 0 && (
                <span className="rounded-full bg-danger-50 px-2 py-0.5 font-semibold text-danger-700">
                  {progress.overdueTasks} overdue
                </span>
              )}
              <span>
                Milestones: {progress.completedMilestones}/
                {progress.totalMilestones}
              </span>
            </div>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-neutral-100">
            <div
              className="h-full rounded-full bg-primary-600 transition-all duration-300"
              style={{ width: `${progress.progressPercentage}%` }}
            />
          </div>
        </section>
      )}

      {/* Milestones Strip */}
      <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-neutral-900">Milestones</h2>
            {selectedMilestoneId && (
              <button
                type="button"
                onClick={() => onSelectMilestone('')}
                className="cursor-pointer rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-medium text-primary-700 hover:bg-primary-100"
              >
                Show all tasks &times;
              </button>
            )}
          </div>
          {canManage && (
            <Button size="xs" variant="secondary" onClick={openCreate}>
              + Add Milestone
            </Button>
          )}
        </div>

        {isLoading && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-lg bg-neutral-100"
              />
            ))}
          </div>
        )}

        {!isLoading && isError && (
          <div className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
            <span>Unable to load milestones.</span>
            <button
              type="button"
              onClick={() => refetch()}
              className="cursor-pointer font-semibold text-primary-600 hover:underline"
            >
              Retry
            </button>
          </div>
        )}

        {!isLoading && !isError && (!milestones || milestones.length === 0) && (
          <p className="text-xs text-neutral-500">
            No milestones yet. Create milestones to group project tasks into phases or deliverables.
          </p>
        )}

        {!isLoading && !isError && milestones && milestones.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {milestones.map((m) => {
              const isSelected = selectedMilestoneId === m.id;
              return (
                <div
                  key={m.id}
                  className={`rounded-lg border p-3 transition-colors ${
                    isSelected
                      ? 'border-primary-400 bg-primary-50/40 ring-1 ring-primary-200'
                      : 'border-neutral-200 bg-neutral-50/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectMilestone(isSelected ? '' : m.id)
                      }
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <p className="truncate text-sm font-semibold text-neutral-900">
                        {m.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-neutral-500">
                        {m.completedTasks}/{m.totalTasks} tasks ({m.progressPercentage}%)
                        {m.dueDate
                          ? ` \u00B7 Due ${new Date(m.dueDate).toLocaleDateString()}`
                          : ''}
                      </p>
                    </button>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        m.status === 'completed'
                          ? 'bg-success-50 text-success-700'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200/80">
                    <div
                      className={`h-full rounded-full transition-all ${
                        m.status === 'completed'
                          ? 'bg-success-500'
                          : 'bg-primary-600'
                      }`}
                      style={{ width: `${m.progressPercentage}%` }}
                    />
                  </div>

                  {canManage && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(m)}
                        className="cursor-pointer font-medium text-primary-700 hover:underline"
                      >
                        {m.status === 'completed' ? 'Reopen' : 'Mark complete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(m)}
                        className="cursor-pointer text-neutral-600 hover:text-neutral-900"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(m)}
                        className="cursor-pointer text-danger-600 hover:text-danger-700"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editing ? 'Edit Milestone' : 'Add Milestone'}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowModal(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="milestone-form"
              loading={createMilestone.isPending || updateMilestone.isPending}
              disabled={!title.trim()}
            >
              {editing ? 'Save' : 'Create'}
            </Button>
          </>
        }
      >
        <form id="milestone-form" onSubmit={handleSave} className="space-y-4">
          <Input
            id="milestone-title"
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Phase 1 Launch"
            autoFocus
          />
          <Textarea
            id="milestone-desc"
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
          />
          <Input
            id="milestone-due"
            type="date"
            label="Target Date (optional)"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
