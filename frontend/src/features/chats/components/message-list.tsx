'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { MessageSquare } from 'lucide-react';
import type { ChatMessage } from '@/types';
import { MessageBubble } from './message-bubble';
import { ErrorState } from '@/components/ui/error-state';
import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/lib/utils/error-messages';

interface MessageListProps {
  roomId: string;
  messages: ChatMessage[];
  currentUserId?: string;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  hasOlder: boolean;
  isLoadingOlder: boolean;
  onLoadOlder: () => void;
  onRetryLoad: () => void;
  onRetryFailedMessage: (msg: ChatMessage) => void;
  onDismissFailedMessage: (clientMessageId: string) => void;
}

function getDateDividerLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round(
    (today.getTime() - msgDay.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function MessageList({
  roomId,
  messages,
  currentUserId,
  isLoading,
  isError,
  error,
  hasOlder,
  isLoadingOlder,
  onLoadOlder,
  onRetryLoad,
  onRetryFailedMessage,
  onDismissFailedMessage,
}: MessageListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const prevRoomIdRef = useRef<string | null>(null);
  const prevLengthRef = useRef<number>(0);
  const prevScrollHeightRef = useRef<number>(0);
  const wasPrependingRef = useRef<boolean>(false);

  // Preserve scroll position when older messages are prepended
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (wasPrependingRef.current && prevScrollHeightRef.current > 0) {
      const diff = el.scrollHeight - prevScrollHeightRef.current;
      el.scrollTop = Math.max(0, el.scrollTop + diff);
      wasPrependingRef.current = false;
      prevScrollHeightRef.current = 0;
    }
  }, [messages.length]);

  // Auto-scroll to bottom on room change, initial load, own message, or near-bottom updates
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const roomChanged = prevRoomIdRef.current !== roomId;
    const grew = messages.length > prevLengthRef.current;
    const lastMsg = messages[messages.length - 1];
    const isOwnLatest = Boolean(lastMsg && lastMsg.senderId === currentUserId);

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNearBottom = distanceFromBottom < 140;

    if (roomChanged || (grew && !wasPrependingRef.current && (isOwnLatest || isNearBottom || prevLengthRef.current === 0))) {
      bottomRef.current?.scrollIntoView({
        behavior: roomChanged || prevLengthRef.current === 0 ? 'auto' : 'smooth',
      });
    }

    prevRoomIdRef.current = roomId;
    prevLengthRef.current = messages.length;
  }, [roomId, messages, currentUserId]);

  function handleScroll() {
    const el = containerRef.current;
    if (!el || !hasOlder || isLoadingOlder) return;
    if (el.scrollTop < 60) {
      wasPrependingRef.current = true;
      prevScrollHeightRef.current = el.scrollHeight;
      onLoadOlder();
    }
  }

  function triggerLoadOlder() {
    const el = containerRef.current;
    if (el) {
      wasPrependingRef.current = true;
      prevScrollHeightRef.current = el.scrollHeight;
    }
    onLoadOlder();
  }

  if (isLoading) {
    return (
      <div className="flex-1 space-y-3 overflow-y-auto bg-neutral-50/70 p-4 sm:p-6">
        <div className="h-12 w-2/3 animate-pulse rounded-2xl bg-neutral-200/70" />
        <div className="ml-auto h-12 w-1/2 animate-pulse rounded-2xl bg-primary-100" />
        <div className="h-14 w-3/5 animate-pulse rounded-2xl bg-neutral-200/70" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-1 items-center justify-center bg-neutral-50/70 p-6">
        <ErrorState message={getErrorMessage(error as Error)} onRetry={onRetryLoad} />
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-neutral-50/70 px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-neutral-200 text-neutral-400 shadow-xs">
          <MessageSquare className="h-6 w-6" />
        </div>
        <p className="mt-3 text-sm font-semibold text-neutral-800">
          No messages in this conversation yet
        </p>
        <p className="mt-1 max-w-xs text-xs text-neutral-500">
          Send the first message below to start collaborating with your team in real time.
        </p>
      </div>
    );
  }

  let lastDivider = '';

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="min-h-0 flex-1 overflow-y-auto bg-neutral-50/70 px-4 py-4 sm:px-6 space-y-3"
    >
      {hasOlder && (
        <div className="flex justify-center pb-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={isLoadingOlder}
            onClick={triggerLoadOlder}
          >
            Load older messages
          </Button>
        </div>
      )}

      {messages.map((msg) => {
        const divider = getDateDividerLabel(msg.createdAt);
        const showDivider = divider && divider !== lastDivider;
        if (showDivider) lastDivider = divider;

        return (
          <div key={msg.id || msg.clientMessageId} className="space-y-3">
            {showDivider && (
              <div className="flex items-center justify-center py-1">
                <span className="rounded-full bg-white px-3 py-0.5 text-[11px] font-medium text-neutral-500 ring-1 ring-neutral-200/80">
                  {divider}
                </span>
              </div>
            )}

            <MessageBubble
              message={msg}
              isOwn={msg.senderId === currentUserId}
              onRetryFailed={onRetryFailedMessage}
              onDismissFailed={onDismissFailedMessage}
            />
          </div>
        );
      })}

      <div ref={bottomRef} />
    </div>
  );
}
