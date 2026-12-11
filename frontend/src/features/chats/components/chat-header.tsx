'use client';

import { ArrowLeft, Hash, Users } from 'lucide-react';
import type { ChatRoomSummary } from '@/types';

interface ChatHeaderProps {
  room: ChatRoomSummary;
  onBack?: () => void;
}

export function ChatHeader({ room, onBack }: ChatHeaderProps) {
  const isSubgroup = room.type === 'subgroup';

  return (
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to chat list"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 md:hidden cursor-pointer"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
        )}

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-semibold ${
            isSubgroup
              ? 'bg-purple-100 text-purple-700'
              : 'bg-primary-100 text-primary-700'
          }`}
        >
          {isSubgroup ? <Hash className="h-4.5 w-4.5" /> : <Users className="h-4.5 w-4.5" />}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-bold text-neutral-900 sm:text-base">
              {room.name}
            </h2>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                isSubgroup
                  ? 'bg-purple-50 text-purple-700 ring-1 ring-purple-200'
                  : 'bg-primary-50 text-primary-700 ring-1 ring-primary-200'
              }`}
            >
              {isSubgroup ? 'Subgroup Chat' : 'Group Chat'}
            </span>
          </div>

          <p className="truncate text-xs text-neutral-500">
            {isSubgroup ? `${room.organizationName} • ` : ''}
            {room.memberCount} {room.memberCount === 1 ? 'member' : 'members'}
          </p>
        </div>
      </div>
    </header>
  );
}
