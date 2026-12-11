'use client';

import { useMemo, useState } from 'react';
import { Search, MessageSquare } from 'lucide-react';
import type { ChatRoomSummary } from '@/types';
import { ChatListItem } from './chat-list-item';
import { ErrorState } from '@/components/ui/error-state';
import { getErrorMessage } from '@/lib/utils/error-messages';

type RoomFilter = 'all' | 'group' | 'subgroup';

interface ChatSidebarProps {
  rooms: ChatRoomSummary[];
  selectedRoomId: string | null;
  currentUserId?: string;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  onSelectRoom: (roomId: string) => void;
}

export function ChatSidebar({
  rooms,
  selectedRoomId,
  currentUserId,
  isLoading,
  isError,
  error,
  onRetry,
  onSelectRoom,
}: ChatSidebarProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RoomFilter>('all');

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rooms.filter((room) => {
      if (filter !== 'all' && room.type !== filter) return false;
      if (!q) return true;
      return (
        room.name.toLowerCase().includes(q) ||
        room.organizationName.toLowerCase().includes(q) ||
        room.lastMessage?.content.toLowerCase().includes(q)
      );
    });
  }, [rooms, filter, search]);

  const totalUnread = useMemo(
    () => rooms.reduce((sum, r) => sum + r.unreadCount, 0),
    [rooms],
  );

  return (
    <aside className="flex h-full w-full flex-col border-r border-neutral-200 bg-white md:w-80 lg:w-96 shrink-0">
      <div className="border-b border-neutral-200/80 px-4 py-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-bold text-neutral-900">Chats</h1>
            <p className="text-xs text-neutral-500">
              {rooms.length} accessible {rooms.length === 1 ? 'room' : 'rooms'}
              {totalUnread > 0 ? ` • ${totalUnread} unread` : ''}
            </p>
          </div>
        </div>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search groups or subgroups..."
            aria-label="Search chats"
            className="w-full rounded-lg border border-neutral-200 bg-neutral-50 py-2 pl-9 pr-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="mt-2.5 flex gap-1 rounded-lg bg-neutral-100 p-1">
          {(['all', 'group', 'subgroup'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`flex-1 rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                filter === tab
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {tab === 'all' ? 'All' : tab === 'group' ? 'Groups' : 'Subgroups'}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
        {isLoading && (
          <div className="space-y-2 p-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-neutral-100" />
            ))}
          </div>
        )}

        {!isLoading && isError && (
          <div className="p-2">
            <ErrorState message={getErrorMessage(error as Error)} onRetry={onRetry} />
          </div>
        )}

        {!isLoading && !isError && filteredRooms.length === 0 && (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-neutral-100 text-neutral-400">
              <MessageSquare className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-neutral-800">
              {search || filter !== 'all' ? 'No matching chats' : 'No chat rooms yet'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              {search || filter !== 'all'
                ? 'Try clearing your search or filter.'
                : 'Join an organization or subgroup to start chatting.'}
            </p>
          </div>
        )}

        {!isLoading &&
          !isError &&
          filteredRooms.map((room) => (
            <ChatListItem
              key={room.id}
              room={room}
              isSelected={room.id === selectedRoomId}
              currentUserId={currentUserId}
              onSelect={onSelectRoom}
            />
          ))}
      </div>
    </aside>
  );
}
