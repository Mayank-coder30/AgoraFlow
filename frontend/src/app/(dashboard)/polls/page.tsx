'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useProposals } from '@/features/proposals/hooks/useProposals';
import { ProposalPriorityBadge, ProposalStageBadge } from '@/features/proposals/components/proposal-badges';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconSearch, IconVote } from '@/components/icons';
import { ProposalStage } from '@/types';
import { formatRelative } from '@/lib/utils';

function formatCountdown(iso: string | null): string {
  if (!iso) return 'No deadline set';
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 'Closing soon';
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  if (days >= 1) return `${days}d ${hours % 24}h left`;
  const mins = Math.max(1, Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)));
  return hours >= 1 ? `${hours}h ${mins}m left` : `${mins}m left`;
}

export default function ActivePollsPage() {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const { data, isLoading, isError, refetch } = useProposals({
    stage: ProposalStage.VOTING,
    search: search || undefined,
    limit: 50,
  });

  const polls = data?.data ?? [];

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearch(searchInput.trim());
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-neutral-200/80 bg-white px-6 py-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-purple-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-purple-700 ring-1 ring-purple-200">
            Live Decisions
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            Active Polls
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Review open proposals currently collecting team ballots and cast your vote before the deadline.
          </p>
        </div>

        <Link href="/proposals" className="shrink-0">
          <Button variant="secondary">All Proposals</Button>
        </Link>
      </header>

      <form onSubmit={handleSearch} className="max-w-md">
        <Input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search active polls..."
          leftIcon={<IconSearch className="h-4 w-4" />}
        />
      </form>

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-48 animate-pulse rounded-xl border border-neutral-200 bg-white"
            />
          ))}
        </div>
      )}

      {!isLoading && isError && <ErrorState onRetry={refetch} />}

      {!isLoading && !isError && polls.length === 0 && (
        <EmptyState
          icon={<IconVote className="h-7 w-7 text-neutral-400" />}
          title="No active polls right now"
          description={
            search
              ? 'No open polls matched your search filter.'
              : 'When an administrator opens voting on a proposal, it will appear here.'
          }
          action={
            search
              ? {
                  label: 'Clear search',
                  onClick: () => {
                    setSearchInput('');
                    setSearch('');
                  },
                }
              : {
                  label: 'Browse Proposals',
                  onClick: () => router.push('/proposals'),
                }
          }
        />
      )}

      {!isLoading && !isError && polls.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {polls.map((poll) => (
            <div
              key={poll.id}
              className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 shadow-xs transition-all hover:border-primary-300 hover:shadow-sm"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <ProposalStageBadge stage={poll.stage} />
                    <ProposalPriorityBadge priority={poll.priorityLevel} />
                    {poll.subgroup && (
                      <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
                        {poll.subgroup.name}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-medium text-purple-700">
                    {formatCountdown(poll.votingEndsAt)}
                  </span>
                </div>

                <h2 className="mt-3 text-base font-semibold text-neutral-900 line-clamp-1">
                  {poll.title}
                </h2>
                <p className="mt-1 text-sm text-neutral-600 line-clamp-2">
                  {poll.description}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-neutral-100 pt-4">
                <div className="text-xs text-neutral-500">
                  <span>Opened {formatRelative(poll.votingStartsAt ?? poll.createdAt)}</span>
                  {poll.quorumPercentage !== null && poll.quorumPercentage > 0 && (
                    <span className="ml-2">• {poll.quorumPercentage}% quorum</span>
                  )}
                </div>

                <Link href={`/proposals/${poll.id}`}>
                  <Button size="sm">View &amp; Vote</Button>
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
