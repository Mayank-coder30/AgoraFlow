'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useProposals } from '@/features/proposals/hooks/useProposals';
import { useHasPermission, useOrgSubgroups } from '@/features/organizations/hooks/useOrganizations';
import {
  ProposalPriorityBadge,
  ProposalStageBadge,
} from '@/features/proposals/components/proposal-badges';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconFileText, IconPlus, IconSearch } from '@/components/icons';
import { Permission, ProposalPriority, ProposalStage } from '@/types';
import { formatRelative } from '@/lib/utils';

const STAGE_TABS: { key: string; label: string; stage?: ProposalStage; mine?: boolean }[] = [
  { key: 'all', label: 'All' },
  { key: 'submitted', label: 'Submitted', stage: ProposalStage.SUBMITTED },
  { key: 'discussion', label: 'Discussion', stage: ProposalStage.DISCUSSION },
  { key: 'voting', label: 'Voting', stage: ProposalStage.VOTING },
  { key: 'review', label: 'Review', stage: ProposalStage.REVIEW },
  { key: 'approved', label: 'Approved', stage: ProposalStage.APPROVED },
  { key: 'rejected', label: 'Rejected', stage: ProposalStage.REJECTED },
  { key: 'drafts', label: 'My Drafts', stage: ProposalStage.DRAFT, mine: true },
];

export default function ProposalsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const page = Number(searchParams.get('page')) || 1;
  const activeTabKey = searchParams.get('tab') || 'all';
  const subgroupId = searchParams.get('subgroupId') || '';
  const priorityLevel = (searchParams.get('priority') as ProposalPriority | '') || '';
  const initialSearch = searchParams.get('search') || '';

  const [searchInput, setSearchInput] = useState(initialSearch);

  const activeTab = STAGE_TABS.find((t) => t.key === activeTabKey) ?? STAGE_TABS[0];
  const canCreate = useHasPermission(Permission.PROPOSAL_CREATE);
  const { data: subgroups } = useOrgSubgroups();

  const { data, isLoading, isError, refetch } = useProposals({
    page,
    stage: activeTab.stage,
    mine: activeTab.mine,
    subgroupId: subgroupId || undefined,
    priorityLevel: priorityLevel || undefined,
    search: initialSearch || undefined,
  });

  function updateQuery(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    const qs = params.toString();
    router.replace(qs ? `/proposals?${qs}` : '/proposals');
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    updateQuery({ search: searchInput.trim() || undefined, page: undefined });
  }

  const proposals = data?.data ?? [];
  const total = data?.meta?.total ?? 0;
  const limit = 20;
  const totalPages = Math.ceil(total / limit);

  const subgroupOptions = [
    { value: '', label: 'All audiences' },
    ...(subgroups ?? []).map((sg) => ({ value: sg.id, label: sg.name })),
  ];

  const priorityOptions = [
    { value: '', label: 'All priorities' },
    { value: ProposalPriority.CRITICAL, label: 'Critical' },
    { value: ProposalPriority.HIGH, label: 'High' },
    { value: ProposalPriority.MEDIUM, label: 'Medium' },
    { value: ProposalPriority.LOW, label: 'Low' },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <header className="flex flex-col gap-4 rounded-2xl border border-neutral-200/80 bg-white px-6 py-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-primary-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary-700 ring-1 ring-primary-100">
              Governance
            </span>
            {!isLoading && !isError && (
              <span className="text-xs font-medium text-neutral-500">
                {total} proposal{total !== 1 ? 's' : ''}
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            Proposals &amp; Discussions
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Draft initiatives, collaborate in discussion threads, and move ideas through organization review.
          </p>
        </div>

        {canCreate && (
          <Link href="/proposals/new" className="shrink-0">
            <Button leftIcon={<IconPlus className="h-4 w-4" />}>
              New Proposal
            </Button>
          </Link>
        )}
      </header>

      {/* Stage Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-neutral-200/80 bg-white p-1.5 shadow-xs">
        {STAGE_TABS.map((tab) => {
          const isActive = tab.key === activeTab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() =>
                updateQuery({
                  tab: tab.key === 'all' ? undefined : tab.key,
                  page: undefined,
                })
              }
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-primary-600 text-white'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filters Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <form onSubmit={handleSearchSubmit} className="sm:col-span-2">
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search proposals by title or summary..."
            leftIcon={<IconSearch className="h-4 w-4" />}
          />
        </form>
        <Select
          options={subgroupOptions}
          value={subgroupId}
          onChange={(val) => updateQuery({ subgroupId: val || undefined, page: undefined })}
        />
        <Select
          options={priorityOptions}
          value={priorityLevel}
          onChange={(val) => updateQuery({ priority: val || undefined, page: undefined })}
        />
      </div>

      {/* Content States */}
      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-xl border border-neutral-200 bg-white p-5"
            />
          ))}
        </div>
      )}

      {!isLoading && isError && <ErrorState onRetry={refetch} />}

      {!isLoading && !isError && proposals.length === 0 && (
        <EmptyState
          icon={<IconFileText className="h-7 w-7 text-neutral-400" />}
          title="No proposals found"
          description={
            initialSearch || activeTab.key !== 'all' || subgroupId || priorityLevel
              ? 'Try clearing or adjusting your active filters.'
              : 'Submit a proposal to start structured team discussion and review.'
          }
          action={
            initialSearch || activeTab.key !== 'all' || subgroupId || priorityLevel
              ? {
                  label: 'Reset filters',
                  onClick: () => {
                    setSearchInput('');
                    router.replace('/proposals');
                  },
                }
              : canCreate
                ? {
                    label: 'Create Proposal',
                    onClick: () => router.push('/proposals/new'),
                  }
                : undefined
          }
        />
      )}

      {!isLoading && !isError && proposals.length > 0 && (
        <>
          <div className="space-y-3">
            {proposals.map((proposal) => {
              const creatorName = proposal.creator
                ? `${proposal.creator.firstName} ${proposal.creator.lastName}`.trim() ||
                  proposal.creator.email
                : 'Member';

              return (
                <Link
                  key={proposal.id}
                  href={`/proposals/${proposal.id}`}
                  className="block rounded-xl border border-neutral-200/80 bg-white p-5 shadow-xs transition-all hover:border-primary-300 hover:shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <ProposalStageBadge stage={proposal.stage} />
                      <ProposalPriorityBadge priority={proposal.priorityLevel} />
                      {proposal.aiCategory && (
                        <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-[11px] font-medium text-primary-700 ring-1 ring-primary-200">
                          {proposal.aiCategory}
                        </span>
                      )}
                      {proposal.subgroup && (
                        <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
                          {proposal.subgroup.name}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-neutral-400">
                      {formatRelative(proposal.createdAt)}
                    </span>
                  </div>

                  <h2 className="mt-2.5 text-base font-semibold text-neutral-900">
                    {proposal.title}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-sm text-neutral-600">
                    {proposal.description}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-neutral-500">
                    <span>Proposed by {creatorName}</span>
                    {proposal.estimatedCost && (
                      <span>Effort/Cost: {proposal.estimatedCost}</span>
                    )}
                    {proposal.votingEndsAt && (
                      <span>
                        Voting ends {new Date(proposal.votingEndsAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => updateQuery({ page: String(page - 1) })}
              >
                Previous
              </Button>
              <span className="text-xs font-medium text-neutral-500">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => updateQuery({ page: String(page + 1) })}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
