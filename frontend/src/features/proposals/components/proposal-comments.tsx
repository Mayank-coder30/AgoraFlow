'use client';

import { useState } from 'react';
import {
  useCreateComment,
  useDeleteComment,
  useProposalComments,
  useUpdateComment,
} from '../hooks/useProposals';
import { useCurrentOrgRole } from '@/features/organizations/hooks/useOrganizations';
import { useAuthStore } from '@/store/auth.store';
import { CommentSentiment, Role } from '@/types';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { IconMessageSquare } from '@/components/icons';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { formatRelative } from '@/lib/utils';

interface ProposalCommentsProps {
  proposalId: string;
  canComment: boolean;
  stageLabel: string;
}

const SENTIMENT_STYLES: Record<
  CommentSentiment,
  { label: string; className: string }
> = {
  [CommentSentiment.POSITIVE]: {
    label: 'Positive',
    className: 'bg-success-50 text-success-700 ring-1 ring-success-200',
  },
  [CommentSentiment.NEGATIVE]: {
    label: 'Concern',
    className: 'bg-danger-50 text-danger-700 ring-1 ring-danger-200',
  },
  [CommentSentiment.NEUTRAL]: {
    label: 'Neutral',
    className: 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200',
  },
  [CommentSentiment.PENDING]: {
    label: 'Analyzing...',
    className: 'bg-primary-50 text-primary-700 ring-1 ring-primary-200',
  },
  [CommentSentiment.UNCATEGORIZED]: {
    label: 'Uncategorized',
    className: 'bg-neutral-100 text-neutral-500 ring-1 ring-neutral-200',
  },
};

export function ProposalComments({
  proposalId,
  canComment,
  stageLabel,
}: ProposalCommentsProps) {
  const { data, isLoading, isError, refetch } = useProposalComments(proposalId);
  const createComment = useCreateComment(proposalId);
  const updateComment = useUpdateComment(proposalId);
  const deleteComment = useDeleteComment(proposalId);

  const currentUser = useAuthStore((s) => s.user);
  const currentRole = useCurrentOrgRole();
  const toast = useToast();

  const [newContent, setNewContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');

  const comments = data?.data ?? [];

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newContent.trim();
    if (!trimmed) return;
    try {
      await createComment.mutateAsync(trimmed);
      setNewContent('');
      toast.success({ title: 'Comment posted' });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleSaveEdit(commentId: string) {
    const trimmed = editingContent.trim();
    if (!trimmed) return;
    try {
      await updateComment.mutateAsync({ commentId, content: trimmed });
      setEditingId(null);
      setEditingContent('');
      toast.success({ title: 'Comment updated' });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleDelete(commentId: string) {
    try {
      await deleteComment.mutateAsync(commentId);
      toast.success({ title: 'Comment deleted' });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs">
      <div className="flex items-center justify-between border-b border-neutral-100 pb-4">
        <div className="flex items-center gap-2">
          <IconMessageSquare className="h-5 w-5 text-neutral-500" />
          <h2 className="text-base font-semibold text-neutral-900">
            Discussion
          </h2>
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600">
            {comments.length}
          </span>
        </div>
        {!canComment && (
          <span className="text-xs text-neutral-500">
            Locked in {stageLabel} stage (comments open in Discussion &amp; Voting)
          </span>
        )}
      </div>

      {canComment ? (
        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          <Textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Share feedback, questions, risks, or implementation suggestions..."
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-neutral-400">
              {newContent.length}/2000 characters
            </span>
            <Button
              type="submit"
              size="sm"
              disabled={!newContent.trim() || createComment.isPending}
            >
              {createComment.isPending ? 'Posting...' : 'Post Comment'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-600">
          Discussion is currently closed because this proposal is in the <strong>{stageLabel}</strong> stage.
        </div>
      )}

      <div className="mt-6 space-y-4">
        {isLoading && (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-lg border border-neutral-100 bg-neutral-50"
              />
            ))}
          </div>
        )}

        {!isLoading && isError && <ErrorState onRetry={refetch} />}

        {!isLoading && !isError && comments.length === 0 && (
          <EmptyState
            icon={<IconMessageSquare className="h-6 w-6 text-neutral-400" />}
            title="No discussion yet"
            description={
              canComment
                ? 'Start the conversation by sharing the first comment above.'
                : 'No comments were recorded on this proposal.'
            }
          />
        )}

        {!isLoading &&
          !isError &&
          comments.map((comment) => {
            const isAuthor = currentUser?.id === comment.authorId;
            const isAdmin = currentRole === Role.ADMIN;
            const canModify =
              (isAuthor && canComment) || isAdmin;
            const authorName = comment.author
              ? `${comment.author.firstName} ${comment.author.lastName}`.trim() ||
                comment.author.email
              : 'Team Member';

            return (
              <div
                key={comment.id}
                className="rounded-lg border border-neutral-200/80 bg-neutral-50/40 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-neutral-900">
                      {authorName}
                    </span>
                    <span className="text-xs text-neutral-400">
                      {formatRelative(comment.createdAt)}
                    </span>
                    {(() => {
                      const badge =
                        SENTIMENT_STYLES[comment.sentiment] ??
                        SENTIMENT_STYLES[CommentSentiment.UNCATEGORIZED];
                      return (
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      );
                    })()}
                  </div>
                  {canModify && editingId !== comment.id && (
                    <div className="flex items-center gap-2">
                      {(isAuthor || isAdmin) && canComment && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(comment.id);
                            setEditingContent(comment.content);
                          }}
                          className="text-xs font-medium text-neutral-500 hover:text-neutral-800 cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(comment.id)}
                        disabled={deleteComment.isPending}
                        className="text-xs font-medium text-danger-600 hover:text-danger-700 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>

                {editingId === comment.id ? (
                  <div className="mt-3 space-y-2">
                    <Textarea
                      value={editingContent}
                      onChange={(e) => setEditingContent(e.target.value)}
                      rows={3}
                      maxLength={2000}
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={!editingContent.trim() || updateComment.isPending}
                        onClick={() => handleSaveEdit(comment.id)}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-neutral-700">
                    {comment.content}
                  </p>
                )}
              </div>
            );
          })}
      </div>
    </section>
  );
}
