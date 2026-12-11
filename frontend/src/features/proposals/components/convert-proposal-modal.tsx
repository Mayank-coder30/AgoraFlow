'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConvertProposalToProject } from '../hooks/useProposals';
import { useOrgMembers } from '@/features/organizations/hooks/useOrganizations';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { formatTaskPriority } from '@/lib/utils';
import {
  TaskPriority,
  type ProjectBreakdownPayload,
  type Proposal,
  type ProposalAiSuggestion,
} from '@/types';

interface EditableTaskRow {
  key: string;
  included: boolean;
  title: string;
  description: string;
  priority: TaskPriority;
  assignedTo: string;
  dueDate: string;
}

function addDaysIso(days?: number): string {
  if (!days || days <= 0) return '';
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function toTaskPriority(val?: string): TaskPriority {
  if (val && Object.values(TaskPriority).includes(val as TaskPriority)) {
    return val as TaskPriority;
  }
  return TaskPriority.MEDIUM;
}

export function ConvertProposalModal({
  isOpen,
  onClose,
  proposal,
  suggestion,
}: {
  isOpen: boolean;
  onClose: () => void;
  proposal: Proposal;
  suggestion: ProposalAiSuggestion<ProjectBreakdownPayload> | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const { data: members } = useOrgMembers();
  const convertMutation = useConvertProposalToProject(proposal.id);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [createMilestone, setCreateMilestone] = useState(true);
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [milestoneDueDate, setMilestoneDueDate] = useState('');
  const [tasks, setTasks] = useState<EditableTaskRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const hasActiveSuggestion =
    Boolean(suggestion) && suggestion?.status !== 'dismissed';

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);

    const activePayload = hasActiveSuggestion ? suggestion!.payload : null;
    const initialName = activePayload?.projectName || proposal.title;
    setName(initialName);
    setDescription(activePayload?.projectDescription || proposal.description);
    setCreateMilestone(true);
    setMilestoneTitle(`${initialName} — Kickoff`);
    setMilestoneDueDate('');

    if (activePayload?.suggestedTasks?.length) {
      setTasks(
        activePayload.suggestedTasks.map((t, idx) => ({
          key: `ai-${idx}-${Date.now()}`,
          included: true,
          title: t.title,
          description: t.description ?? '',
          priority: toTaskPriority(t.priority),
          assignedTo: '',
          dueDate: addDaysIso(t.estimatedDaysFromStart),
        })),
      );
    } else {
      setTasks([
        {
          key: `manual-0-${Date.now()}`,
          included: true,
          title: `Implement: ${proposal.title}`,
          description: '',
          priority: TaskPriority.MEDIUM,
          assignedTo: '',
          dueDate: '',
        },
      ]);
    }
  }, [isOpen, proposal.title, proposal.description, suggestion, hasActiveSuggestion]);

  const assigneeOptions = useMemo(
    () => [
      { value: '', label: 'Unassigned' },
      ...(members?.map((m) => ({
        value: m.userId,
        label: m.user
          ? `${m.user.firstName} ${m.user.lastName}`.trim() || m.user.email
          : m.userId,
      })) ?? []),
    ],
    [members],
  );

  const priorityOptions = useMemo(
    () =>
      Object.values(TaskPriority).map((p) => ({
        value: p,
        label: formatTaskPriority(p),
      })),
    [],
  );

  const includedTasks = tasks.filter((t) => t.included && t.title.trim());

  function updateTaskRow(key: string, patch: Partial<EditableTaskRow>) {
    setTasks((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function addBlankTask() {
    setTasks((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}-${prev.length}`,
        included: true,
        title: '',
        description: '',
        priority: TaskPriority.MEDIUM,
        assignedTo: '',
        dueDate: '',
      },
    ]);
  }

  function removeTaskRow(key: string) {
    setTasks((prev) => prev.filter((row) => row.key !== key));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Project name is required.');
      return;
    }

    if (includedTasks.length === 0) {
      setFormError('Select or add at least one task before creating the project.');
      return;
    }

    try {
      const response = await convertMutation.mutateAsync({
        name: trimmedName,
        description: description.trim() || undefined,
        suggestionId: hasActiveSuggestion ? suggestion!.id : undefined,
        createMilestone,
        milestoneTitle: createMilestone
          ? milestoneTitle.trim() || `${trimmedName} — Kickoff`
          : undefined,
        milestoneDueDate:
          createMilestone && milestoneDueDate ? milestoneDueDate : undefined,
        tasks: includedTasks.map((t) => ({
          title: t.title.trim(),
          description: t.description.trim() || undefined,
          priority: t.priority,
          assignedTo: t.assignedTo || undefined,
          dueDate: t.dueDate || undefined,
        })),
      });

      const created = response.data.data;
      toast.success({
        title: `Project "${created?.project.name ?? trimmedName}" created`,
        description: `${created?.tasks.length ?? includedTasks.length} confirmed tasks added.`,
      });
      onClose();
      if (created?.project.id) {
        router.push(`/projects/${created.project.id}`);
      }
    } catch (err) {
      const msg = getErrorMessage(err as Error);
      setFormError(msg);
      toast.error({ title: msg });
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Confirm Project & Tasks"
      description="Review, edit, assign, and confirm every task before converting this approved proposal into an active execution project."
      size="xl"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={convertMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="convert-proposal-form"
            loading={convertMutation.isPending}
            disabled={!name.trim() || includedTasks.length === 0}
          >
            Confirm &amp; Create Project ({includedTasks.length} tasks)
          </Button>
        </>
      }
    >
      <form
        id="convert-proposal-form"
        onSubmit={handleSubmit}
        className="space-y-5 max-h-[68vh] overflow-y-auto pr-1"
      >
        {formError && (
          <div className="rounded-lg border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-sm text-danger-700">
            {formError}
          </div>
        )}

        <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4">
          <Input
            id="convert-project-name"
            label="Project Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Execution project name"
            required
          />
          <Textarea
            id="convert-project-description"
            label="Project Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Scope and objectives..."
          />
        </div>

        {/* Initial Milestone Option */}
        <div className="rounded-xl border border-neutral-200 bg-white p-4 space-y-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-neutral-900">
            <input
              type="checkbox"
              checked={createMilestone}
              onChange={(e) => setCreateMilestone(e.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
            />
            Create an initial kickoff milestone and group tasks under it
          </label>
          {createMilestone && (
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Input
                  id="convert-milestone-title"
                  label="Milestone Title"
                  value={milestoneTitle}
                  onChange={(e) => setMilestoneTitle(e.target.value)}
                  placeholder="Phase 1 Kickoff"
                />
              </div>
              <Input
                id="convert-milestone-due"
                type="date"
                label="Target Date (optional)"
                value={milestoneDueDate}
                onChange={(e) => setMilestoneDueDate(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* Human Confirmation Task List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">
                Tasks to Create ({includedTasks.length} selected)
              </h3>
              <p className="text-xs text-neutral-500">
                {hasActiveSuggestion
                  ? 'Pre-populated from AI suggestions — uncheck, edit, or assign teammates.'
                  : 'Define initial execution tasks for this project.'}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={addBlankTask}
            >
              + Add Task
            </Button>
          </div>

          <div className="space-y-3">
            {tasks.map((row, idx) => (
              <div
                key={row.key}
                className={`rounded-xl border p-3.5 transition-colors ${
                  row.included
                    ? 'border-neutral-200 bg-white'
                    : 'border-neutral-100 bg-neutral-50 opacity-60'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Include task ${idx + 1}`}
                    checked={row.included}
                    onChange={(e) =>
                      updateTaskRow(row.key, { included: e.target.checked })
                    }
                    className="mt-2 h-4 w-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                  />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <Input
                        value={row.title}
                        onChange={(e) =>
                          updateTaskRow(row.key, { title: e.target.value })
                        }
                        placeholder={`Task ${idx + 1} title`}
                        disabled={!row.included}
                      />
                      {tasks.length > 1 && (
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          onClick={() => removeTaskRow(row.key)}
                        >
                          Remove
                        </Button>
                      )}
                    </div>

                    <Input
                      value={row.description}
                      onChange={(e) =>
                        updateTaskRow(row.key, { description: e.target.value })
                      }
                      placeholder="Optional description"
                      disabled={!row.included}
                    />

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <Select
                        value={row.priority}
                        onChange={(val) =>
                          updateTaskRow(row.key, {
                            priority: val as TaskPriority,
                          })
                        }
                        options={priorityOptions}
                        size="sm"
                      />
                      <Select
                        value={row.assignedTo}
                        onChange={(val) =>
                          updateTaskRow(row.key, { assignedTo: val })
                        }
                        options={assigneeOptions}
                        placeholder="Unassigned"
                        size="sm"
                      />
                      <Input
                        type="date"
                        value={row.dueDate}
                        onChange={(e) =>
                          updateTaskRow(row.key, { dueDate: e.target.value })
                        }
                        disabled={!row.included}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}
