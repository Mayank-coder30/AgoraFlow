import { create } from 'zustand';

const MAX_NOTIFICATIONS = 50;
const DEDUP_WINDOW_MS = 2000;

export interface AppNotification {
  id: string;
  type: string;
  title?: string;
  message: string;
  entityId?: string;
  entityType?: 'task' | 'project' | 'organization' | 'proposal' | 'notification';
  actorId: string;
  createdAt: string;
  read: boolean;
}

interface NotificationState {
  notifications: AppNotification[];
  unreadCount: number;
  setNotifications: (items: AppNotification[], unreadCount?: number) => void;
  addNotification: (n: AppNotification) => void;
  markAsRead: (id: string) => void;
  markAllRead: () => void;
  clearNotifications: () => void;
}

export const useNotificationStore = create<NotificationState>()((set, get) => ({
  notifications: [],
  unreadCount: 0,

  setNotifications: (items, unreadCount) => {
    const sliced = items.slice(0, MAX_NOTIFICATIONS);
    set({
      notifications: sliced,
      unreadCount:
        unreadCount !== undefined
          ? unreadCount
          : sliced.filter((x) => !x.read).length,
    });
  },

  addNotification: (n) => {
    const { notifications } = get();

    // Dedup: same id or same type + entityId within window
    const isDuplicate = notifications.some(
      (existing) =>
        existing.id === n.id ||
        (existing.type === n.type &&
          existing.entityId === n.entityId &&
          Date.now() - new Date(existing.createdAt).getTime() < DEDUP_WINDOW_MS),
    );
    if (isDuplicate) return;

    const updated = [n, ...notifications].slice(0, MAX_NOTIFICATIONS);
    set((state) => ({
      notifications: updated,
      unreadCount: n.read ? state.unreadCount : state.unreadCount + 1,
    }));
  },

  markAsRead: (id) => {
    const target = get().notifications.find((n) => n.id === id);
    if (!target || target.read) return;

    import('@/lib/api/notifications.api').then(({ notificationsApi }) => {
      notificationsApi.markAsRead(id).catch(() => {});
    });

    set((state) => ({
      notifications: state.notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n,
      ),
      unreadCount: Math.max(0, state.unreadCount - 1),
    }));
  },

  markAllRead: () => {
    // Fire-and-forget API call
    import('@/lib/api/notifications.api').then(({ notificationsApi }) => {
      notificationsApi.markAllAsRead().catch(() => {});
    });
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
      unreadCount: 0,
    }));
  },

  clearNotifications: () =>
    set({ notifications: [], unreadCount: 0 }),
}));
