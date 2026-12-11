'use client';

import { RotateCw, X } from 'lucide-react';
import type { ChatMessage } from '@/types';

interface MessageBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
  onRetryFailed?: (message: ChatMessage) => void;
  onDismissFailed?: (clientMessageId: string) => void;
}

function getInitials(firstName?: string, lastName?: string): string {
  const f = (firstName || '').trim().charAt(0).toUpperCase();
  const l = (lastName || '').trim().charAt(0).toUpperCase();
  return `${f}${l}` || 'U';
}

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function MessageBubble({
  message,
  isOwn,
  onRetryFailed,
  onDismissFailed,
}: MessageBubbleProps) {
  const senderName = `${message.sender.firstName} ${message.sender.lastName}`.trim();
  const timeLabel = formatMessageTime(message.createdAt);
  const isFailed = message.deliveryStatus === 'failed';
  const isSending = message.deliveryStatus === 'sending';

  if (isOwn) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div
          className={`max-w-[78%] sm:max-w-[68%] rounded-2xl rounded-br-xs px-3.5 py-2.5 text-sm shadow-xs ${
            isFailed
              ? 'bg-danger-50 text-danger-900 ring-1 ring-danger-300'
              : 'bg-primary-600 text-white'
          }`}
        >
          <p className="whitespace-pre-wrap break-words leading-relaxed">
            {message.content}
          </p>
          <div
            className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] tabular-nums ${
              isFailed ? 'text-danger-700' : 'text-primary-100'
            }`}
          >
            {isSending && <span>Sending...</span>}
            {isFailed && <span>Failed to send</span>}
            {!isSending && !isFailed && <span>{timeLabel}</span>}
          </div>
        </div>

        {isFailed && (
          <div className="flex items-center gap-2 text-xs">
            {onRetryFailed && (
              <button
                type="button"
                onClick={() => onRetryFailed(message)}
                className="inline-flex items-center gap-1 font-medium text-danger-600 hover:text-danger-700 cursor-pointer"
              >
                <RotateCw className="h-3 w-3" />
                Retry
              </button>
            )}
            {onDismissFailed && message.clientMessageId && (
              <button
                type="button"
                onClick={() => onDismissFailed(message.clientMessageId!)}
                className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-700 cursor-pointer"
              >
                <X className="h-3 w-3" />
                Dismiss
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-end gap-2.5 justify-start">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-[11px] font-semibold text-neutral-700">
        {getInitials(message.sender.firstName, message.sender.lastName)}
      </div>

      <div className="max-w-[78%] sm:max-w-[68%] rounded-2xl rounded-bl-xs border border-neutral-200 bg-white px-3.5 py-2.5 shadow-xs">
        <p className="text-xs font-semibold text-primary-700">
          {senderName || 'Team Member'}
        </p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-900">
          {message.content}
        </p>
        <div className="mt-1 flex justify-end text-[10px] tabular-nums text-neutral-400">
          <span>{timeLabel}</span>
        </div>
      </div>
    </div>
  );
}
