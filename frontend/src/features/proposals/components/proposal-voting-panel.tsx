'use client';

import { useCastVote, useProposalResults, useProposalVote } from '../hooks/useProposals';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { ProposalStage, VoteType, type DecisionRecommendation } from '@/types';

interface ProposalVotingPanelProps {
  proposalId: string;
  stage: ProposalStage;
  canVote: boolean;
  votingEndsAt: string | null;
}

const RECOMMENDATION_BADGES: Record<
  DecisionRecommendation,
  { label: string; className: string }
> = {
  pass: {
    label: 'Recommended: Approve',
    className: 'bg-success-50 text-success-700 ring-1 ring-success-200',
  },
  fail: {
    label: 'Below Approval Threshold',
    className: 'bg-danger-50 text-danger-700 ring-1 ring-danger-200',
  },
  quorum_not_met: {
    label: 'Quorum Not Met',
    className: 'bg-warning-50 text-warning-700 ring-1 ring-warning-200',
  },
  no_votes: {
    label: 'Awaiting Decisive Votes',
    className: 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200',
  },
};

function getDeadlineText(votingEndsAt: string | null, stage: ProposalStage): string {
  if (!votingEndsAt) return 'No voting deadline recorded';
  const end = new Date(votingEndsAt);
  const diffMs = end.getTime() - Date.now();
  if (stage !== ProposalStage.VOTING || diffMs <= 0) {
    return `Voting closed ${end.toLocaleString()}`;
  }
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  if (days >= 1) {
    return `Closes in ${days}d ${hours % 24}h (${end.toLocaleDateString()})`;
  }
  const mins = Math.max(1, Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60)));
  return hours >= 1 ? `Closes in ${hours}h ${mins}m` : `Closes in ${mins}m`;
}

export function ProposalVotingPanel({
  proposalId,
  stage,
  canVote,
  votingEndsAt,
}: ProposalVotingPanelProps) {
  const toast = useToast();
  const {
    data: results,
    isLoading: resultsLoading,
    isError: resultsError,
    refetch: refetchResults,
  } = useProposalResults(proposalId);
  const { data: userVote } = useProposalVote(proposalId);
  const castVote = useCastVote(proposalId);

  const isVotingOpen = stage === ProposalStage.VOTING;

  async function handleVote(choice: VoteType) {
    try {
      const res = await castVote.mutateAsync(choice);
      const changed = res.data.data?.changed;
      toast.success({
        title: changed ? `Vote updated to ${choice.toUpperCase()}` : `Vote recorded (${choice.toUpperCase()})`,
      });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-neutral-900">
            Voting &amp; Quorum
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            {getDeadlineText(votingEndsAt, stage)}
          </p>
        </div>

        {results && (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              RECOMMENDATION_BADGES[results.recommendation].className
            }`}
          >
            {RECOMMENDATION_BADGES[results.recommendation].label}
          </span>
        )}
      </div>

      {/* Ballot Controls */}
      {isVotingOpen && (
        <div className="space-y-3">
          {canVote ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-neutral-600">
                  {userVote?.voteType
                    ? `Your current vote: ${userVote.voteType.toUpperCase()} (you can change it before the deadline)`
                    : 'Cast your ballot before voting closes:'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  {
                    type: VoteType.YES,
                    label: 'Vote Yes',
                    activeClass: 'border-success-500 bg-success-50 text-success-800 ring-2 ring-success-200',
                  },
                  {
                    type: VoteType.NO,
                    label: 'Vote No',
                    activeClass: 'border-danger-500 bg-danger-50 text-danger-800 ring-2 ring-danger-200',
                  },
                  {
                    type: VoteType.ABSTAIN,
                    label: 'Abstain',
                    activeClass: 'border-neutral-500 bg-neutral-100 text-neutral-900 ring-2 ring-neutral-200',
                  },
                ].map((opt) => {
                  const isSelected = userVote?.voteType === opt.type;
                  return (
                    <Button
                      key={opt.type}
                      type="button"
                      variant="secondary"
                      disabled={castVote.isPending}
                      onClick={() => handleVote(opt.type)}
                      className={`h-10 font-medium transition-all ${
                        isSelected ? opt.activeClass : ''
                      }`}
                    >
                      {opt.label}
                    </Button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-xs text-warning-800">
              {userVote && !userVote.eligible
                ? 'Voting on this proposal is restricted to members assigned to its target subgroup.'
                : 'Voting is currently unavailable for your account.'}
            </div>
          )}
        </div>
      )}

      {/* Results & Quorum */}
      {resultsLoading && (
        <div className="space-y-2.5">
          <div className="h-4 w-1/3 animate-pulse rounded bg-neutral-100" />
          <div className="h-16 animate-pulse rounded-lg bg-neutral-50" />
        </div>
      )}

      {!resultsLoading && resultsError && <ErrorState onRetry={refetchResults} />}

      {!resultsLoading && !resultsError && results && (
        <div className="space-y-4">
          {results.totalVotes === 0 ? (
            <p className="rounded-lg border border-neutral-100 bg-neutral-50 px-4 py-3 text-sm text-neutral-500">
              No ballots have been cast yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {[
                {
                  label: 'Yes',
                  count: results.votes.yes,
                  barClass: 'bg-success-500',
                },
                {
                  label: 'No',
                  count: results.votes.no,
                  barClass: 'bg-danger-500',
                },
                {
                  label: 'Abstain',
                  count: results.votes.abstain,
                  barClass: 'bg-neutral-400',
                },
              ].map((row) => {
                const pct =
                  results.totalVotes > 0
                    ? Math.round((row.count / results.totalVotes) * 100)
                    : 0;
                return (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-neutral-700">{row.label}</span>
                      <span className="tabular-nums text-neutral-500">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${row.barClass}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quorum & Approval Summary Grid */}
          <div className="grid grid-cols-1 gap-3 border-t border-neutral-100 pt-4 sm:grid-cols-3">
            <div className="rounded-lg border border-neutral-100 bg-neutral-50/70 px-3.5 py-2.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                Turnout
              </span>
              <p className="mt-1 text-sm font-semibold text-neutral-900 tabular-nums">
                {results.totalVotes} / {results.eligibleVoters} ({results.turnoutPercent}%)
              </p>
            </div>

            <div className="rounded-lg border border-neutral-100 bg-neutral-50/70 px-3.5 py-2.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                Quorum ({results.quorumPercentage}%)
              </span>
              <p className="mt-1 text-sm font-semibold text-neutral-900">
                {results.quorumPercentage === 0
                  ? 'Not required'
                  : results.quorumMet
                    ? `Met (${results.totalVotes}/${results.quorumRequiredVotes})`
                    : `Need ${results.quorumRequiredVotes} votes`}
              </p>
            </div>

            <div className="rounded-lg border border-neutral-100 bg-neutral-50/70 px-3.5 py-2.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                Approval ({results.approvalThreshold}% req.)
              </span>
              <p className="mt-1 text-sm font-semibold text-neutral-900 tabular-nums">
                {results.decisiveVotes > 0 ? `${results.approvalPercent}% Yes` : 'No Yes/No votes'}
              </p>
            </div>
          </div>

          {stage === ProposalStage.REVIEW && (
            <p className="text-xs text-neutral-500">
              Voting has ended. Organization administrators review these results and record the final decision in Governance Actions.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
