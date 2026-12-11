'use client';

import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useOrgSubgroups } from '@/features/organizations/hooks/useOrganizations';
import { ProposalPriority, ProposalStage } from '@/types';
import type { CreateProposalPayload, UpdateProposalPayload } from '@/lib/api/proposals.api';

const proposalSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(255, 'Title must be 255 characters or fewer'),
  description: z
    .string()
    .trim()
    .min(1, 'Description is required')
    .max(10000, 'Description must be 10,000 characters or fewer'),
  problemStatement: z.string().max(5000, 'Problem statement must be 5,000 characters or fewer').optional(),
  expectedBenefits: z.string().max(5000, 'Expected benefits must be 5,000 characters or fewer').optional(),
  priorityLevel: z.nativeEnum(ProposalPriority),
  estimatedCost: z.string().max(120, 'Estimated cost must be 120 characters or fewer').optional(),
  estimatedImpact: z.string().max(255, 'Estimated impact must be 255 characters or fewer').optional(),
  subgroupId: z.string().optional(),
});

export type ProposalFormValues = z.infer<typeof proposalSchema>;

interface ProposalFormProps {
  mode: 'create' | 'edit';
  initialValues?: Partial<ProposalFormValues>;
  isSubmitting?: boolean;
  serverError?: string | null;
  onCancel?: () => void;
  onSubmitCreate?: (payload: CreateProposalPayload) => Promise<void> | void;
  onSubmitEdit?: (payload: UpdateProposalPayload) => Promise<void> | void;
}

const PRIORITY_OPTIONS = [
  { value: ProposalPriority.LOW, label: 'Low priority' },
  { value: ProposalPriority.MEDIUM, label: 'Medium priority' },
  { value: ProposalPriority.HIGH, label: 'High priority' },
  { value: ProposalPriority.CRITICAL, label: 'Critical priority' },
];

export function ProposalForm({
  mode,
  initialValues,
  isSubmitting,
  serverError,
  onCancel,
  onSubmitCreate,
  onSubmitEdit,
}: ProposalFormProps) {
  const { data: subgroups } = useOrgSubgroups();

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProposalFormValues>({
    resolver: zodResolver(proposalSchema),
    defaultValues: {
      title: initialValues?.title ?? '',
      description: initialValues?.description ?? '',
      problemStatement: initialValues?.problemStatement ?? '',
      expectedBenefits: initialValues?.expectedBenefits ?? '',
      priorityLevel: initialValues?.priorityLevel ?? ProposalPriority.MEDIUM,
      estimatedCost: initialValues?.estimatedCost ?? '',
      estimatedImpact: initialValues?.estimatedImpact ?? '',
      subgroupId: initialValues?.subgroupId ?? '',
    },
  });

  useEffect(() => {
    if (initialValues && mode === 'edit') {
      reset({
        title: initialValues.title ?? '',
        description: initialValues.description ?? '',
        problemStatement: initialValues.problemStatement ?? '',
        expectedBenefits: initialValues.expectedBenefits ?? '',
        priorityLevel: initialValues.priorityLevel ?? ProposalPriority.MEDIUM,
        estimatedCost: initialValues.estimatedCost ?? '',
        estimatedImpact: initialValues.estimatedImpact ?? '',
        subgroupId: initialValues.subgroupId ?? '',
      });
    }
  }, [initialValues, mode, reset]);

  const subgroupOptions = [
    { value: '', label: 'Organization-wide (all members)' },
    ...(subgroups ?? []).map((sg) => ({
      value: sg.id,
      label: `${sg.name} (subgroup only)`,
    })),
  ];

  async function submitWithStage(
    values: ProposalFormValues,
    stage?: ProposalStage.DRAFT | ProposalStage.SUBMITTED,
  ) {
    if (mode === 'create' && onSubmitCreate) {
      await onSubmitCreate({
        title: values.title.trim(),
        description: values.description.trim(),
        problemStatement: values.problemStatement?.trim() || undefined,
        expectedBenefits: values.expectedBenefits?.trim() || undefined,
        priorityLevel: values.priorityLevel,
        estimatedCost: values.estimatedCost?.trim() || undefined,
        estimatedImpact: values.estimatedImpact?.trim() || undefined,
        subgroupId: values.subgroupId || undefined,
        stage,
      });
      return;
    }

    if (mode === 'edit' && onSubmitEdit) {
      await onSubmitEdit({
        title: values.title.trim(),
        description: values.description.trim(),
        problemStatement: values.problemStatement?.trim() || null,
        expectedBenefits: values.expectedBenefits?.trim() || null,
        priorityLevel: values.priorityLevel,
        estimatedCost: values.estimatedCost?.trim() || null,
        estimatedImpact: values.estimatedImpact?.trim() || null,
        subgroupId: values.subgroupId ? values.subgroupId : null,
      });
    }
  }

  return (
    <form
      onSubmit={handleSubmit((vals) => submitWithStage(vals, ProposalStage.SUBMITTED))}
      className="space-y-5"
    >
      {serverError && (
        <div
          role="alert"
          className="rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700"
        >
          {serverError}
        </div>
      )}

      <Input
        id="proposal-title"
        label="Proposal Title"
        placeholder="e.g., Standardize API Rate Limiting & Caching Policy"
        error={errors.title?.message}
        {...register('title')}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="priorityLevel"
          render={({ field }) => (
            <Select
              label="Priority Level"
              options={PRIORITY_OPTIONS}
              value={field.value}
              onChange={field.onChange}
              error={errors.priorityLevel?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="subgroupId"
          render={({ field }) => (
            <Select
              label="Target Audience"
              options={subgroupOptions}
              value={field.value ?? ''}
              onChange={field.onChange}
              hint="Subgroup proposals are visible only to assigned members and admins."
            />
          )}
        />
      </div>

      <Textarea
        id="proposal-description"
        label="Summary & Proposed Solution"
        rows={5}
        placeholder="Describe what you propose, how it should work, and key trade-offs..."
        error={errors.description?.message}
        {...register('description')}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Textarea
          id="proposal-problem"
          label="Problem Statement (optional)"
          rows={3}
          placeholder="What pain point or gap does this address?"
          error={errors.problemStatement?.message}
          {...register('problemStatement')}
        />
        <Textarea
          id="proposal-benefits"
          label="Expected Benefits (optional)"
          rows={3}
          placeholder="Measurable outcomes or team improvements..."
          error={errors.expectedBenefits?.message}
          {...register('expectedBenefits')}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          id="proposal-cost"
          label="Estimated Cost / Effort (optional)"
          placeholder="e.g., 2 sprints, $400/mo"
          error={errors.estimatedCost?.message}
          {...register('estimatedCost')}
        />
        <Input
          id="proposal-impact"
          label="Estimated Impact (optional)"
          placeholder="e.g., Reduces onboarding time by 40%"
          error={errors.estimatedImpact?.message}
          {...register('estimatedImpact')}
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-neutral-100 pt-4">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        )}
        {mode === 'create' ? (
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={handleSubmit((vals) => submitWithStage(vals, ProposalStage.DRAFT))}
            >
              Save as Draft
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Submitting...' : 'Submit Proposal'}
            </Button>
          </>
        ) : (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Save Changes'}
          </Button>
        )}
      </div>
    </form>
  );
}
