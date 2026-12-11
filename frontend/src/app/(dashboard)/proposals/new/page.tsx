'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCreateProposal } from '@/features/proposals/hooks/useProposals';
import { ProposalForm } from '@/features/proposals/components/proposal-form';
import { IconChevronLeft } from '@/components/icons';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import type { CreateProposalPayload } from '@/lib/api/proposals.api';

export default function NewProposalPage() {
  const router = useRouter();
  const createProposal = useCreateProposal();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  async function handleCreate(payload: CreateProposalPayload) {
    setServerError(null);
    try {
      const res = await createProposal.mutateAsync(payload);
      const createdId = res.data.data?.id;
      toast.success({
        title: payload.stage === 'draft' ? 'Draft saved' : 'Proposal submitted',
      });
      router.push(createdId ? `/proposals/${createdId}` : '/proposals');
    } catch (err) {
      const message = getErrorMessage(err as Error);
      setServerError(message);
      toast.error({ title: message });
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/proposals"
          className="inline-flex items-center gap-1 text-sm font-medium text-neutral-500 hover:text-neutral-800"
        >
          <IconChevronLeft className="h-4 w-4" />
          Back to Proposals
        </Link>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-neutral-900">
          Create Proposal
        </h1>
        <p className="mt-1 text-sm text-neutral-500">
          Define the problem, proposed solution, and expected benefits. Save as a private draft or submit directly to your team.
        </p>
      </div>

      <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs">
        <ProposalForm
          mode="create"
          isSubmitting={createProposal.isPending}
          serverError={serverError}
          onCancel={() => router.push('/proposals')}
          onSubmitCreate={handleCreate}
        />
      </div>
    </div>
  );
}
