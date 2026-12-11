import { io, Socket } from 'socket.io-client';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:3000';

let socket: Socket | null = null;
let currentOrgId: string | null = null;
let currentChatRoomId: string | null = null;
const socketListeners = new Set<(socket: Socket | null) => void>();

function notifySocketListeners(): void {
  socketListeners.forEach((listener) => listener(socket));
}

export function subscribeSocketChange(
  listener: (socket: Socket | null) => void,
): () => void {
  socketListeners.add(listener);
  listener(socket);
  return () => {
    socketListeners.delete(listener);
  };
}

export function getSocket(): Socket | null {
  return socket;
}

export function connectSocket(token: string): Socket {
  if (socket?.connected) return socket;

  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }

  socket = io(SOCKET_URL, {
    path: '/socket.io',
    auth: { token },
    // Polling first often succeeds when raw WebSocket upgrade fails (dev proxies / some browsers).
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 30000,
    timeout: 20_000,
  });

  socket.on('connect', () => {
    console.debug('[Socket] Connected:', socket?.id);
    if (currentOrgId) {
      joinOrgRoom(currentOrgId);
    }
    if (currentChatRoomId) {
      joinChatRoom(currentChatRoomId);
    }
  });

  socket.on('disconnect', (reason) => {
    console.debug('[Socket] Disconnected:', reason);
  });

  socket.on('auth_error', (data: { message: string }) => {
    console.warn('[Socket] Auth error:', data.message);
    disconnectSocket();
  });

  socket.on('connect_error', (err) => {
    console.warn('[Socket] Connection error:', err.message);
    if (err.message?.includes('unauthorized') || err.message?.includes('jwt')) {
      disconnectSocket();
    }
  });

  notifySocketListeners();
  return socket;
}

export function updateToken(token: string): void {
  if (!socket) return;
  socket.auth = { token };
  socket.disconnect().connect();
}

export function disconnectSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  currentOrgId = null;
  currentChatRoomId = null;
  notifySocketListeners();
}

export function joinOrgRoom(orgId: string): void {
  currentOrgId = orgId;
  socket?.emit('join-org', { orgId });
}

export function leaveOrgRoom(orgId: string): void {
  if (currentOrgId === orgId) {
    currentOrgId = null;
  }
  socket?.emit('leave-org', { orgId });
}

export function joinChatRoom(
  roomId: string,
  onResult?: (res: { status: string; message?: string }) => void,
): void {
  currentChatRoomId = roomId;
  socket?.emit('join-chat', { roomId }, (ack?: { status: string; message?: string }) => {
    if (ack && onResult) {
      onResult(ack);
    }
  });
}

export function leaveChatRoom(roomId: string): void {
  if (currentChatRoomId === roomId) {
    currentChatRoomId = null;
  }
  socket?.emit('leave-chat', { roomId });
}
