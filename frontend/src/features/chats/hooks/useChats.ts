'use client';

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { chatApi } from '@/lib/api/chat.api';
import { useAuthStore } from '@/store/auth.store';
import type { ChatMessage, ChatMessagesPage, ChatRoomSummary } from '@/types';

export const chatKeys = {
  all: ['chats'] as const,
  rooms: () => ['chats', 'rooms'] as const,
  unreadCount: () => ['chats', 'unread-count'] as const,
  messages: (roomId: string) => ['chats', 'messages', roomId] as const,
};

/**
 * Merges a new or reconciled server message into an infinite message cache
 * without creating duplicates (matches on server `id` or `clientMessageId`).
 */
export function appendUniqueMessageToInfiniteData(
  data: InfiniteData<ChatMessagesPage> | undefined,
  incoming: ChatMessage,
): InfiniteData<ChatMessagesPage> | undefined {
  if (!data || data.pages.length === 0) return data;

  const exists = data.pages.some((page) =>
    page.messages.some(
      (m) =>
        m.id === incoming.id ||
        (Boolean(incoming.clientMessageId) &&
          m.clientMessageId === incoming.clientMessageId),
    ),
  );

  if (exists) {
    return {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        messages: page.messages.map((m) =>
          m.id === incoming.id ||
          (Boolean(incoming.clientMessageId) &&
            m.clientMessageId === incoming.clientMessageId)
            ? { ...incoming, deliveryStatus: undefined }
            : m,
        ),
      })),
    };
  }

  const lastIndex = data.pages.length - 1;
  return {
    ...data,
    pages: data.pages.map((page, idx) =>
      idx === lastIndex
        ? { ...page, messages: [...page.messages, incoming] }
        : page,
    ),
  };
}

export function useChatRooms() {
  const status = useAuthStore((s) => s.status);

  return useQuery({
    queryKey: chatKeys.rooms(),
    queryFn: () => chatApi.listRooms().then((r) => r.data.data ?? []),
    enabled: status === 'authenticated',
  });
}

export function useTotalChatUnreadCount() {
  const status = useAuthStore((s) => s.status);

  return useQuery({
    queryKey: chatKeys.unreadCount(),
    queryFn: () => chatApi.getUnreadCount().then((r) => r.data.data?.count ?? 0),
    enabled: status === 'authenticated',
  });
}

export function useChatMessages(roomId: string | null) {
  return useInfiniteQuery({
    queryKey: roomId ? chatKeys.messages(roomId) : ['chats', 'messages', 'none'],
    queryFn: ({ pageParam }) =>
      chatApi
        .listMessages(roomId!, {
          beforeId: pageParam ?? undefined,
          limit: 50,
        })
        .then((r) => r.data.data!),
    initialPageParam: null as string | null,
    getNextPageParam: () => undefined,
    getPreviousPageParam: (firstPage) =>
      firstPage.hasMore ? firstPage.nextCursor : undefined,
    enabled: Boolean(roomId),
  });
}

export function useSendChatMessage(roomId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: { content: string; clientMessageId: string }) => {
      if (!roomId) throw new Error('No chat room selected');
      return chatApi.sendMessage(roomId, payload).then((r) => r.data.data!);
    },
    onSuccess: (saved) => {
      if (!roomId) return;
      queryClient.setQueryData<InfiniteData<ChatMessagesPage>>(
        chatKeys.messages(roomId),
        (prev) => appendUniqueMessageToInfiniteData(prev, saved),
      );
      queryClient.invalidateQueries({ queryKey: chatKeys.rooms() });
      queryClient.invalidateQueries({ queryKey: chatKeys.unreadCount() });
    },
  });
}

export function useMarkChatRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      roomId,
      lastReadMessageId,
    }: {
      roomId: string;
      lastReadMessageId?: string;
    }) => chatApi.markRead(roomId, lastReadMessageId).then((r) => r.data.data!),
    onSuccess: (_data, variables) => {
      queryClient.setQueryData<ChatRoomSummary[]>(chatKeys.rooms(), (rooms) =>
        rooms?.map((r) =>
          r.id === variables.roomId ? { ...r, unreadCount: 0 } : r,
        ),
      );
      queryClient.invalidateQueries({ queryKey: chatKeys.unreadCount() });
    },
  });
}
