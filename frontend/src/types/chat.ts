export type ChatRoomType = 'group' | 'subgroup';

export interface ChatLastMessagePreview {
  id: string;
  content: string;
  senderId: string;
  senderName: string;
  createdAt: string;
}

export interface ChatRoomSummary {
  id: string;
  type: ChatRoomType;
  organizationId: string;
  organizationName: string;
  subgroupId: string | null;
  name: string;
  memberCount: number;
  unreadCount: number;
  lastMessage: ChatLastMessagePreview | null;
  lastMessageAt: string | null;
  createdAt: string;
}

export interface ChatSender {
  id: string;
  firstName: string;
  lastName: string;
}

export interface ChatMessage {
  id: string;
  chatRoomId: string;
  organizationId: string;
  senderId: string;
  sender: ChatSender;
  content: string;
  clientMessageId: string | null;
  createdAt: string;
  updatedAt: string;
  deliveryStatus?: 'sending' | 'failed';
}

export interface ChatMessagesPage {
  messages: ChatMessage[];
  hasMore: boolean;
  nextCursor: string | null;
}
