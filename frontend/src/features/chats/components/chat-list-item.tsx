'use client';

import { Users, Hash } from 'lucide-react';
import type { ChatRoomSummary } from '@/types';
import { UnreadBadge } from './unread-badge';

interface ChatListItemProps {
  room: ChatRoomSummary;
  isSelected: boolean;
  currentUserId?: string;
  onSelect: (roomId: string) => void;
}

function formatChatTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMsg = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfMsg.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (diffDays === 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (diffDays === 1) {
    return 'Yesterday';
  }
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function ChatListItem({
  room,
  isSelected,
  currentUserId,
  onSelect,
}: ChatListItemProps) {
  const isSubgroup = room.type === 'subgroup';
  const lastTime = formatChatTime(room.lastMessageAt);

  let preview = 'No messages yet';
  if (room.lastMessage) {
    const prefix =
      room.lastMessage.senderId === currentUserId
        ? 'You'
        : room.lastMessage.senderName.split(' ')[0] || room.lastMessage.senderName;
    preview = `${prefix}: ${room.lastMessage.content}`;
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(room.id)}
      className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
        isSelected
          ? 'bg-primary-50/90 ring-1 ring-primary-200'
          : 'hover:bg-neutral-50'
      }`}
    >
      <div
        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-semibold ${
          isSubgroup
            ? 'bg-purple-100 text-purple-700'
            : 'bg-primary-100 text-primary-700'
        }`}
      >
        {isSubgroup ? <Hash className="h-4.5 w-4.5" /> : <Users className="h-4.5 w-4.5" />}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold text-neutral-900">
            {room.name}
          </span>
          {lastTime && (
            <span
              className={`shrink-0 text-[11px] tabular-nums ${
                room.unreadCount > 0 ? 'font-semibold text-primary-600' : 'text-neutral-400'
              }`}
            >
              {lastTime}
            </span>
          )}
        </div>

        <div className="mt-0.5 flex items-center gap-1.5">
          <span
            className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              isSubgroup
                ? 'bg-purple-50 text-purple-700 ring-1 ring-purple-200/70'
                : 'bg-primary-50 text-primary-700 ring-1 ring-primary-200/70'
            }`}
          >
            {isSubgroup ? 'Subgroup' : 'Group'}
          </span>
          {isSubgroup && (
            <span className="truncate text-[11px] text-neutral-400">
              {room.organizationName}
            </span>
          )}
        </div>

        <div className="mt-1 flex items-center justify-between gap-2">
          <p
            className={`truncate text-xs ${
              room.unreadCount > 0 ? 'font-medium text-neutral-800' : 'text-neutral-500'
            }`}
          >
            {preview}
          </p>
          <UnreadBadge count={room.unreadCount} />
        </div>
      </div>
    </button>
  );
}
