'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  useCurrentOrgRole,
  useOrgMembers,
} from '@/features/organizations/hooks/useOrganizations';
import {
  useProjectMilestones,
  useProjects,
} from '@/features/projects/hooks/useProjects';
import {
  useAddTaskDependency,
  useDeleteTask,
  useRemoveTaskDependency,
  useTaskDependencies,
  useTasksByProject,
} from '@/features/tasks/hooks/useTasks';
import { useAuthStore } from '@/store/auth.store';
import type { Task, Membership, Project } from '@/types';
import { Role, TaskStatus } from '@/types';
import { getTaskDueLabel } from '@/features/tasks/lib/due-date-label';
import { formatTaskPriority, formatTaskStatus } from '@/lib/utils';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { useToast } from '@/components/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { Select } from '@/components/ui/select';
import { AttachmentsPanel } from '@/features/attachments/components/attachments-panel';
import {
  IconX,
  IconEdit,
  IconCalendar,
  IconFolder,
  IconUserCircle,
} from '@/components/icons';

const DRAWER_MS = 320;

interface TaskDetailsDrawerProps {
  task: Task | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (task: Task) => void;
}

function DetailRow({
  icon,
  iconClass,
  label,
  children,
}: {
  icon: React.ReactNode;
  iconClass: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 rounded-xl border border-neutral-100 bg-white p-3.5 shadow-xs ring-1 ring-neutral-100/80">
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
          {label}
        </p>
        <div className="mt-1">{children}</div>
      </div>
    </div>
  );
}

export function TaskDetailsDrawer({
  task,
  isOpen,
  onClose,
  onEdit,
}: TaskDetailsDrawerProps) {
  const toast = useToast();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const currentRole = useCurrentOrgRole();
  const { data: members } = useOrgMembers();
  const { data: projectsData } = useProjects();
  const projects = projectsData?.data;

  /** Keeps content mounted while exit animation runs after parent clears `task`. */
  const [panelTask, setPanelTask] = useState<Task | null>(null);
  const [visible, setVisible] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [selectedBlockerId, setSelectedBlockerId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const activeTaskId = panelTask?.id ?? '';
  const activeProjectId = panelTask?.projectId ?? '';
  const { data: dependencies } = useTaskDependencies(activeTaskId);
  const { data: projectTasksData } = useTasksByProject(activeProjectId, {
    limit: 100,
  });
  const { data: milestones } = useProjectMilestones(activeProjectId);
  const addDependency = useAddTaskDependency(activeTaskId);
  const removeDependency = useRemoveTaskDependency(activeTaskId);
  const deleteTask = useDeleteTask();

  const blockerCandidateOptions = useMemo(() => {
    const existingBlockerIds = new Set(
      dependencies?.blockedBy.map((d) => d.id) ?? [],
    );
    const items = (projectTasksData?.data ?? []).filter(
      (t) => t.id !== activeTaskId && !existingBlockerIds.has(t.id),
    );
    return items.map((t) => ({ value: t.id, label: t.title }));
  }, [projectTasksData?.data, dependencies?.blockedBy, activeTaskId]);

  useEffect(() => {
    if (isOpen && task) {
      setPanelTask(task);
      setSelectedBlockerId('');
      setConfirmDelete(false);
      setVisible(true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setAnimating(true));
      });
      document.body.style.overflow = 'hidden';
      return undefined;
    }
    if (!visible) return undefined;
    setAnimating(false);
    const timer = window.setTimeout(() => {
      setVisible(false);
      setPanelTask(null);
      document.body.style.overflow = '';
    }, DRAWER_MS);
    return () => window.clearTimeout(timer);
  }, [isOpen, task, visible]);

  const handleEsc = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose],
  );

  useEffect(() => {
    if (!visible) return;
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [visible, handleEsc]);

  useEffect(() => {
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  if (!visible || !panelTask) return null;

  const assignee = panelTask.assignedTo
    ? members?.find((m: Membership) => m.userId === panelTask.assignedTo)
    : null;
  const project = projects?.find((p: Project) => p.id === panelTask.projectId);
  const milestone = panelTask.milestoneId
    ? milestones?.find((m) => m.id === panelTask.milestoneId)
    : null;
  const canDelete =
    currentRole === Role.ADMIN || panelTask.createdBy === currentUserId;

  async function handleAddDependency() {
    if (!selectedBlockerId || !panelTask) return;
    try {
      await addDependency.mutateAsync(selectedBlockerId);
      setSelectedBlockerId('');
      toast.success({ title: 'Blocking task added' });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleRemoveDependency(dependsOnTaskId: string) {
    try {
      await removeDependency.mutateAsync(dependsOnTaskId);
      toast.success({ title: 'Dependency removed' });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleDeleteTask() {
    if (!panelTask) return;
    try {
      await deleteTask.mutateAsync(panelTask.id);
      toast.success({ title: 'Task deleted' });
      onClose();
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }
  const dueLabel = getTaskDueLabel(panelTask.dueDate, panelTask.status);
  const isDueUrgent =
    dueLabel === 'Overdue' ||
    dueLabel === 'Due today' ||
    dueLabel === 'Due tomorrow';

  const backdropClass = animating ? 'opacity-100' : 'opacity-0';
  const panelClass = animating ? 'translate-x-0' : 'translate-x-full';

  const statusVariant =
    panelTask.status === TaskStatus.TODO
      ? 'todo'
      : panelTask.status === TaskStatus.IN_PROGRESS
        ? 'in-progress'
        : 'done';

  const priorityVariant =
    panelTask.priority === 'urgent'
      ? 'urgent'
      : panelTask.priority === 'high'
        ? 'high'
        : panelTask.priority === 'medium'
          ? 'medium'
          : 'low';

  return (
    <div className="fixed inset-0 z-60 flex justify-end">
      <button
        type="button"
        className={`absolute inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity duration-300 ease-out ${backdropClass}`}
        style={{ transitionDuration: `${DRAWER_MS}ms` }}
        aria-label="Close panel"
        onClick={onClose}
      />
      <aside
        className={`relative flex h-full w-full max-w-lg flex-col overflow-hidden border-l border-neutral-200/90 bg-white shadow-[-12px_0_48px_-8px_rgba(15,23,42,0.15)] transition-transform ease-[cubic-bezier(0.16,1,0.3,1)] ${panelClass}`}
        style={{ transitionDuration: `${DRAWER_MS}ms` }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-details-title"
      >
        {/* Accent rail */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-linear-to-b from-primary-500 via-primary-600 to-primary-700"
          aria-hidden
        />

        {/* Header */}
        <header className="relative border-b border-neutral-100 bg-linear-to-br from-white via-white to-primary-50/35 px-6 pb-5 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-600/90">
                Task details
              </p>
              <h2
                id="task-details-title"
                className="mt-2 text-xl font-bold leading-snug tracking-tight text-neutral-900 sm:text-[1.35rem]"
              >
                {panelTask.title}
              </h2>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge variant={statusVariant}>{formatTaskStatus(panelTask.status)}</Badge>
                <Badge variant={priorityVariant}>
                  {formatTaskPriority(panelTask.priority)} priority
                </Badge>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-transparent text-neutral-400 transition-colors hover:border-neutral-200 hover:bg-white hover:text-neutral-800"
              aria-label="Close"
            >
              <IconX className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          <div className="space-y-8">
            {/* Description */}
            <section>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
                Description
              </h3>
              {panelTask.description ? (
                <div className="mt-3 rounded-xl border border-neutral-100 bg-neutral-50/70 px-4 py-3.5">
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-neutral-700">
                    {panelTask.description}
                  </p>
                </div>
              ) : (
                <p className="mt-3 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/40 px-4 py-6 text-center text-sm text-neutral-400">
                  No description added yet.
                </p>
              )}
            </section>

            {/* Metadata */}
            <section>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
                Details
              </h3>
              <div className="mt-3 flex flex-col gap-3">
                {project && (
                  <DetailRow
                    icon={<IconFolder className="h-5 w-5" />}
                    iconClass="bg-primary-50 text-primary-700 ring-1 ring-primary-100/80"
                    label="Project"
                  >
                    <p className="truncate text-sm font-semibold text-neutral-900">{project.name}</p>
                  </DetailRow>
                )}

                {milestone && (
                  <DetailRow
                    icon={<IconCalendar className="h-5 w-5" />}
                    iconClass="bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100/80"
                    label="Milestone"
                  >
                    <p className="truncate text-sm font-semibold text-neutral-900">
                      {milestone.title}
                    </p>
                  </DetailRow>
                )}

                <DetailRow
                  icon={<IconCalendar className="h-5 w-5" />}
                  iconClass={
                    dueLabel === 'Overdue'
                      ? 'bg-danger-50 text-danger-600 ring-1 ring-danger-100/80'
                      : isDueUrgent
                        ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-100/80'
                        : 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200/60'
                  }
                  label="Due date"
                >
                  <p
                    className={`text-sm font-semibold ${
                      dueLabel === 'Overdue' ? 'text-danger-600' : 'text-neutral-900'
                    }`}
                  >
                    {dueLabel ?? 'No due date'}
                  </p>
                </DetailRow>

                <DetailRow
                  icon={<IconUserCircle className="h-5 w-5" />}
                  iconClass="bg-violet-50 text-violet-700 ring-1 ring-violet-100/80"
                  label="Assignee"
                >
                  {assignee?.user ? (
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        firstName={assignee.user.firstName}
                        lastName={assignee.user.lastName}
                        size="sm"
                      />
                      <span className="text-sm font-semibold text-neutral-900">
                        {assignee.user.firstName} {assignee.user.lastName}
                      </span>
                    </div>
                  ) : (
                    <p className="text-sm font-medium text-neutral-500">Unassigned</p>
                  )}
                </DetailRow>
              </div>
            </section>

            {/* Task Dependencies */}
            <section>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
                Dependencies
              </h3>
              <div className="mt-3 space-y-3 rounded-xl border border-neutral-100 bg-white p-4 shadow-xs">
                <div>
                  <p className="text-xs font-semibold text-neutral-700">
                    Blocked by ({dependencies?.blockedBy.length ?? 0})
                  </p>
                  {dependencies?.blockedBy.length ? (
                    <ul className="mt-2 space-y-1.5">
                      {dependencies.blockedBy.map((dep) => (
                        <li
                          key={dep.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-neutral-100 bg-neutral-50 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-neutral-900">
                              {dep.title}
                            </p>
                            <span className="text-[10px] uppercase text-neutral-500">
                              {formatTaskStatus(dep.status)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveDependency(dep.id)}
                            disabled={removeDependency.isPending}
                            className="cursor-pointer text-[11px] font-medium text-danger-600 hover:underline"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-neutral-400">
                      No blocking tasks.
                    </p>
                  )}
                </div>

                {blockerCandidateOptions.length > 0 && (
                  <div className="flex items-center gap-2 border-t border-neutral-100 pt-3">
                    <div className="min-w-0 flex-1">
                      <Select
                        id="task-add-blocker"
                        value={selectedBlockerId}
                        onChange={setSelectedBlockerId}
                        options={blockerCandidateOptions}
                        placeholder="Select blocking task..."
                        size="sm"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={!selectedBlockerId || addDependency.isPending}
                      onClick={handleAddDependency}
                    >
                      Add
                    </Button>
                  </div>
                )}

                {(dependencies?.blocking.length ?? 0) > 0 && (
                  <div className="border-t border-neutral-100 pt-3">
                    <p className="text-xs font-semibold text-neutral-700">
                      Blocking ({dependencies!.blocking.length})
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {dependencies!.blocking.map((child) => (
                        <li
                          key={child.id}
                          className="truncate text-xs text-neutral-600"
                        >
                          &bull; {child.title} ({formatTaskStatus(child.status)})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>

            {/* Attachments */}
            <section>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
                Attachments
              </h3>
              <div className="mt-3">
                <AttachmentsPanel
                  entityType="task"
                  entityId={panelTask.id}
                  compact
                />
              </div>
            </section>
          </div>
        </div>

        {/* Footer */}
        <footer className="border-t border-neutral-200/90 bg-linear-to-t from-neutral-50/95 to-white px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.08)]">
          {confirmDelete ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-danger-700">
                Delete this task permanently from the active board?
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  className="flex-1"
                  loading={deleteTask.isPending}
                  onClick={handleDeleteTask}
                >
                  Confirm Delete
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button
                className="flex-1 shadow-md shadow-primary-600/15"
                size="lg"
                leftIcon={<IconEdit className="h-4 w-4" />}
                onClick={() => {
                  onEdit(panelTask);
                  onClose();
                }}
              >
                Edit task
              </Button>
              {canDelete && (
                <Button
                  type="button"
                  variant="danger"
                  size="lg"
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete
                </Button>
              )}
            </div>
          )}
        </footer>
      </aside>
    </div>
  );
}
