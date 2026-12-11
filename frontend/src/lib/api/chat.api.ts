import { apiClient } from './client';
import { normalizeError } from './errors';
import type { ApiResponse, ChatMessage, ChatMessagesPage, ChatRoomSummary } from '@/types';

export const chatApi = {
  listRooms() {
    return apiClient
      .get<ApiResponse<ChatRoomSummary[]>>('/chats/rooms')
      .catch(normalizeError);
  },

  getUnreadCount() {
    return apiClient
      .get<ApiResponse<{ count: number }>>('/chats/unread-count')
      .catch(normalizeError);
  },

  getRoomDetail(roomId: string) {
    return apiClient
      .get<ApiResponse<ChatRoomSummary>>(`/chats/rooms/${roomId}`)
      .catch(normalizeError);
  },

  listMessages(roomId: string, params?: { beforeId?: string; limit?: number }) {
    return apiClient
      .get<ApiResponse<ChatMessagesPage>>(`/chats/rooms/${roomId}/messages`, { params })
      .catch(normalizeError);
  },

  sendMessage(roomId: string, payload: { content: string; clientMessageId?: string }) {
    return apiClient
      .post<ApiResponse<ChatMessage>>(`/chats/rooms/${roomId}/messages`, payload)
      .catch(normalizeError);
  },

  markRead(roomId: string, lastReadMessageId?: string) {
    return apiClient
      .post<ApiResponse<{ roomId: string; lastReadMessageId: string | null }>>(
        `/chats/rooms/${roomId}/read`,
        lastReadMessageId ? { lastReadMessageId } : {},
      )
      .catch(normalizeError);
  },
};
