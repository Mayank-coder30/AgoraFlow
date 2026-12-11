'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/auth.store';
import { useChatRooms } from '@/features/chats/hooks/useChats';
import { ChatSidebar, ChatWindow } from '@/features/chats/components';
import { PageSkeleton } from '@/components/ui/page-skeleton';

function ChatsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomParam = searchParams.get('room');
  const user = useAuthStore((s) => s.user);
  const roomsQuery = useChatRooms();

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(roomParam);
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(roomParam));

  const rooms = useMemo(() => roomsQuery.data ?? [], [roomsQuery.data]);

  // Sync selection from URL query param or clear if access was revoked
  useEffect(() => {
    if (roomsQuery.isLoading || roomsQuery.isError) return;

    if (roomParam && rooms.some((r) => r.id === roomParam)) {
      setSelectedRoomId(roomParam);
      return;
    }

    if (selectedRoomId && !rooms.some((r) => r.id === selectedRoomId)) {
      setSelectedRoomId(rooms[0]?.id ?? null);
      setMobileShowThread(false);
      return;
    }

    if (!selectedRoomId && rooms.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 768) {
      setSelectedRoomId(rooms[0].id);
    }
  }, [roomParam, rooms, selectedRoomId, roomsQuery.isLoading, roomsQuery.isError]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  );

  function handleSelectRoom(roomId: string) {
    setSelectedRoomId(roomId);
    setMobileShowThread(true);
    router.replace(`/chats?room=${encodeURIComponent(roomId)}`, { scroll: false });
  }

  function handleBackMobile() {
    setMobileShowThread(false);
    router.replace('/chats', { scroll: false });
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] min-h-[520px] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xs">
      <div
        className={`${
          mobileShowThread ? 'hidden md:flex' : 'flex'
        } h-full w-full md:w-auto shrink-0`}
      >
        <ChatSidebar
          rooms={rooms}
          selectedRoomId={selectedRoomId}
          currentUserId={user?.id}
          isLoading={roomsQuery.isLoading}
          isError={roomsQuery.isError}
          error={roomsQuery.error}
          onRetry={() => roomsQuery.refetch()}
          onSelectRoom={handleSelectRoom}
        />
      </div>

      <div
        className={`${
          mobileShowThread ? 'flex' : 'hidden md:flex'
        } min-w-0 flex-1`}
      >
        <ChatWindow room={selectedRoom} onBack={handleBackMobile} />
      </div>
    </div>
  );
}

export default function ChatsPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="dashboard" />}>
      <ChatsWorkspace />
    </Suspense>
  );
}
