'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { joinChatRoom, leaveChatRoom } from '@/lib/socket';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import {
  useChatMessages,
  useMarkChatRead,
  useSendChatMessage,
} from '../hooks/useChats';
import { ChatHeader } from './chat-header';
import { MessageList } from './message-list';
import { MessageInput } from './message-input';
import type { ChatMessage, ChatRoomSummary } from '@/types';

interface ChatWindowProps {
  room: ChatRoomSummary | null;
  onBack?: () => void;
}

function generateClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function ChatWindow({ room, onBack }: ChatWindowProps) {
  const user = useAuthStore((s) => s.user);
  const toast = useToast();
  const roomId = room?.id ?? null;

  const messagesQuery = useChatMessages(roomId);
  const sendMutation = useSendChatMessage(roomId);
  const { mutate: markReadMutate } = useMarkChatRead();

  const [pendingByRoom, setPendingByRoom] = useState<Record<string, ChatMessage[]>>({});
  const [socketDenied, setSocketDenied] = useState(false);
  const lastMarkedRef = useRef<string | null>(null);

  // Join/leave Socket.IO chat room on room selection
  useEffect(() => {
    setSocketDenied(false);
    lastMarkedRef.current = null;
    if (!roomId) return;

    joinChatRoom(roomId, (ack) => {
      if (ack.status === 'error') {
        setSocketDenied(true);
      }
    });

    return () => {
      leaveChatRoom(roomId);
    };
  }, [roomId]);

  const serverMessages = useMemo(() => {
    const pages = messagesQuery.data?.pages ?? [];
    const seen = new Set<string>();
    const combined: ChatMessage[] = [];
    for (const page of pages) {
      for (const msg of page.messages) {
        if (!seen.has(msg.id)) {
          seen.add(msg.id);
          combined.push(msg);
        }
      }
    }
    return combined;
  }, [messagesQuery.data]);

  // Clean up optimistic items already reconciled into serverMessages
  useEffect(() => {
    if (!roomId || serverMessages.length === 0) return;
    const serverClientIds = new Set(
      serverMessages.map((m) => m.clientMessageId).filter((id): id is string => Boolean(id)),
    );
    setPendingByRoom((prev) => {
      const list = prev[roomId];
      if (!list || list.length === 0) return prev;
      const filtered = list.filter(
        (m) => !m.clientMessageId || !serverClientIds.has(m.clientMessageId),
      );
      if (filtered.length === list.length) return prev;
      return { ...prev, [roomId]: filtered };
    });
  }, [roomId, serverMessages]);

  // Automatically mark latest message read while viewing the active room
  useEffect(() => {
    if (!roomId || !room || serverMessages.length === 0) return;
    const latest = serverMessages[serverMessages.length - 1];
    const markKey = `${roomId}:${latest.id}`;

    const needsRead =
      room.unreadCount > 0 || latest.senderId !== user?.id;
    if (needsRead && lastMarkedRef.current !== markKey) {
      lastMarkedRef.current = markKey;
      markReadMutate({ roomId, lastReadMessageId: latest.id });
    }
  }, [roomId, room, serverMessages, user?.id, markReadMutate]);

  const mergedMessages = useMemo(() => {
    if (!roomId) return [];
    const pending = pendingByRoom[roomId] ?? [];
    if (pending.length === 0) return serverMessages;
    const serverClientIds = new Set(
      serverMessages.map((m) => m.clientMessageId).filter((id): id is string => Boolean(id)),
    );
    const unresolved = pending.filter(
      (m) => !m.clientMessageId || !serverClientIds.has(m.clientMessageId),
    );
    return [...serverMessages, ...unresolved];
  }, [roomId, serverMessages, pendingByRoom]);

  const dispatchMessage = useCallback(
    async (content: string, clientMessageId: string) => {
      if (!roomId || !room || !user) return;

      const optimistic: ChatMessage = {
        id: clientMessageId,
        chatRoomId: roomId,
        organizationId: room.organizationId,
        senderId: user.id,
        sender: {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
        },
        content,
        clientMessageId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deliveryStatus: 'sending',
      };

      setPendingByRoom((prev) => {
        const list = prev[roomId] ?? [];
        const existingIdx = list.findIndex((m) => m.clientMessageId === clientMessageId);
        const nextList =
          existingIdx >= 0
            ? list.map((m, i) => (i === existingIdx ? optimistic : m))
            : [...list, optimistic];
        return { ...prev, [roomId]: nextList };
      });

      try {
        await sendMutation.mutateAsync({ content, clientMessageId });
        setPendingByRoom((prev) => {
          const list = prev[roomId] ?? [];
          return {
            ...prev,
            [roomId]: list.filter((m) => m.clientMessageId !== clientMessageId),
          };
        });
      } catch (err) {
        setPendingByRoom((prev) => {
          const list = prev[roomId] ?? [];
          return {
            ...prev,
            [roomId]: list.map((m) =>
              m.clientMessageId === clientMessageId
                ? { ...m, deliveryStatus: 'failed' }
                : m,
            ),
          };
        });
        toast.error({ title: getErrorMessage(err as Error) });
      }
    },
    [roomId, room, user, sendMutation, toast],
  );

  function handleSend(content: string) {
    dispatchMessage(content, generateClientMessageId());
  }

  function handleRetryFailed(msg: ChatMessage) {
    if (!msg.clientMessageId) return;
    dispatchMessage(msg.content, msg.clientMessageId);
  }

  function handleDismissFailed(clientMessageId: string) {
    if (!roomId) return;
    setPendingByRoom((prev) => ({
      ...prev,
      [roomId]: (prev[roomId] ?? []).filter((m) => m.clientMessageId !== clientMessageId),
    }));
  }

  if (!room) {
    return (
      <section className="hidden flex-1 flex-col items-center justify-center bg-neutral-50/60 px-6 text-center md:flex">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white border border-neutral-200 text-primary-600 shadow-xs">
          <MessageSquare className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-base font-bold text-neutral-900">
          Select a conversation
        </h2>
        <p className="mt-1 max-w-sm text-sm text-neutral-500">
          Choose a group or subgroup chat from the left panel to message your team in real time.
        </p>
      </section>
    );
  }

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-white">
      <ChatHeader room={room} onBack={onBack} />

      {socketDenied && (
        <div className="border-b border-danger-200 bg-danger-50 px-4 py-2 text-xs text-danger-700">
          Your access to this chat room has changed. Messages can no longer be delivered here.
        </div>
      )}

      <MessageList
        roomId={room.id}
        messages={mergedMessages}
        currentUserId={user?.id}
        isLoading={messagesQuery.isLoading}
        isError={messagesQuery.isError}
        error={messagesQuery.error}
        hasOlder={Boolean(messagesQuery.hasPreviousPage)}
        isLoadingOlder={messagesQuery.isFetchingPreviousPage}
        onLoadOlder={() => messagesQuery.fetchPreviousPage()}
        onRetryLoad={() => messagesQuery.refetch()}
        onRetryFailedMessage={handleRetryFailed}
        onDismissFailedMessage={handleDismissFailed}
      />

      <MessageInput
        disabled={socketDenied || messagesQuery.isError}
        onSend={handleSend}
      />
    </section>
  );
}
