'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { subscribeSocketChange } from '@/lib/socket';
import { SocketEvents } from '@/lib/socket/events';
import { useNotificationStore } from '@/store/notification.store';
import type { RealtimeEvent, Task, ApiResponse } from '@/types';
import { taskKeys } from '@/features/tasks/hooks/useTasks';
import { projectKeys } from '@/features/projects/hooks/useProjects';
import { orgKeys } from '@/features/organizations/hooks/useOrganizations';
import { proposalKeys } from '@/features/proposals/hooks/useProposals';
import {
  chatKeys,
  appendUniqueMessageToInfiniteData,
} from '@/features/chats/hooks/useChats';
import type { ChatMessage, ChatMessagesPage, ChatRoomSummary } from '@/types';
import type { InfiniteData } from '@tanstack/react-query';

/**
 * Core realtime bridge: socket events → cache updates + notifications.
 *
 * Strategy:
 * - task.updated: targeted cache merge (instant) + invalidate (safety net)
 * - task.created/deleted, project/member events: invalidate only
 * - All events: also invalidate activity cache (activity is a derived view)
 * - Notifications: created for other users' actions only (skip self via actorId)
 * - Reconnect: org-scoped refetch to close data gaps
 *
 * Optimistic + socket collision safety:
 * Both optimistic updates and socket events converge on server truth via
 * invalidateQueries. Event deduplication prevents double processing.
 */
export function useSocketEvents() {
  const queryClient = useQueryClient();
  const hasConnectedBefore = useRef(false);

  useEffect(() => {
    let cleanupSocket: (() => void) | undefined;
    const seenEvents = new Set<string>();

    const unsubscribe = subscribeSocketChange((socket) => {
      cleanupSocket?.();
      cleanupSocket = undefined;
      if (!socket) return;

      // --- Reconnect refetch ---
      function handleConnect() {
        if (hasConnectedBefore.current) {
          // Refetch stale data after reconnect — events during gap are lost
          queryClient.invalidateQueries({ queryKey: taskKeys.all });
          queryClient.invalidateQueries({ queryKey: projectKeys.all });
          queryClient.invalidateQueries({ queryKey: proposalKeys.all });
          queryClient.invalidateQueries({ queryKey: orgKeys.members });
          queryClient.invalidateQueries({ queryKey: ['activity'] });
          queryClient.invalidateQueries({ queryKey: ['analytics'] });
          queryClient.invalidateQueries({ queryKey: chatKeys.all });
        }
        hasConnectedBefore.current = true;
      }

      // --- Direct user notification pushed by NotificationsService ---
      function handleDirectNotification(event: RealtimeEvent) {
        if (seenEvents.has(event.eventId)) return;
        seenEvents.add(event.eventId);

        const payload = (event.data ?? {}) as {
          id?: string;
          type?: string;
          title?: string;
          message?: string;
          entityType?: 'task' | 'project' | 'organization' | 'proposal' | 'notification';
          entityId?: string;
          actorId?: string;
          read?: boolean;
          createdAt?: string;
        };

        useNotificationStore.getState().addNotification({
          id: payload.id || event.eventId,
          type: payload.type || event.type,
          title: payload.title,
          message: payload.message || payload.title || 'New notification',
          entityId: payload.entityId ?? event.entityId,
          entityType: payload.entityType,
          actorId: payload.actorId ?? event.actorId,
          createdAt: payload.createdAt ?? event.timestamp,
          read: Boolean(payload.read),
        });
      }

      // --- Event handler ---
      function handleEvent(event: RealtimeEvent) {
        // Deduplicate: backend can re-deliver on reconnect
        if (seenEvents.has(event.eventId)) return;
        seenEvents.add(event.eventId);

        if (seenEvents.size > 500) {
          const entries = Array.from(seenEvents);
          entries.slice(0, 250).forEach((id) => seenEvents.delete(id));
        }

        switch (event.type) {
          case SocketEvents.TASK_UPDATED: {
            const payload = event.data as
              | {
                  changes?: Partial<Task>;
                  snapshot?: Partial<Task>;
                  id?: string;
                }
              | undefined;
            const taskId = event.entityId || payload?.id;
            const patch: Partial<Task> | undefined = payload?.changes
              ? {
                  ...payload.changes,
                  ...(payload.snapshot?.status !== undefined
                    ? { status: payload.snapshot.status }
                    : {}),
                  ...(payload.snapshot?.assignedTo !== undefined
                    ? { assignedTo: payload.snapshot.assignedTo }
                    : {}),
                }
              : undefined;

            if (taskId && patch) {
              queryClient.setQueriesData<ApiResponse<Task[]>>(
                { queryKey: taskKeys.all },
                (old) => {
                  if (!old?.data) return old;
                  return {
                    ...old,
                    data: old.data.map((t) =>
                      t.id === taskId ? { ...t, ...patch } : t,
                    ),
                  };
                },
              );
            }

            queryClient.invalidateQueries({ queryKey: taskKeys.all });
            queryClient.invalidateQueries({ queryKey: projectKeys.all });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            if (event.entityId) {
              queryClient.invalidateQueries({ queryKey: taskKeys.detail(event.entityId) });
              queryClient.invalidateQueries({ queryKey: taskKeys.dependencies(event.entityId) });
            }
            break;
          }

          case SocketEvents.TASK_CREATED:
          case SocketEvents.TASK_DELETED:
          case SocketEvents.TASK_DEPENDENCY_ADDED:
          case SocketEvents.TASK_DEPENDENCY_REMOVED:
            queryClient.invalidateQueries({ queryKey: taskKeys.all });
            queryClient.invalidateQueries({ queryKey: projectKeys.all });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            if (event.entityId) {
              queryClient.invalidateQueries({ queryKey: taskKeys.detail(event.entityId) });
            }
            break;

          case SocketEvents.PROJECT_CREATED:
          case SocketEvents.PROJECT_UPDATED:
          case SocketEvents.PROJECT_DELETED:
          case SocketEvents.MILESTONE_CREATED:
          case SocketEvents.MILESTONE_UPDATED:
          case SocketEvents.MILESTONE_DELETED:
            queryClient.invalidateQueries({ queryKey: projectKeys.all });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            if (event.entityId) {
              queryClient.invalidateQueries({ queryKey: projectKeys.detail(event.entityId) });
            }
            break;

          case SocketEvents.PROPOSAL_CREATED:
          case SocketEvents.PROPOSAL_UPDATED:
          case SocketEvents.PROPOSAL_STAGE_CHANGED:
          case SocketEvents.PROPOSAL_VOTING_CLOSED:
          case SocketEvents.PROPOSAL_IMPLEMENTED:
          case SocketEvents.PROPOSAL_DELETED:
            queryClient.invalidateQueries({ queryKey: proposalKeys.all });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            if (event.type === SocketEvents.PROPOSAL_IMPLEMENTED) {
              queryClient.invalidateQueries({ queryKey: projectKeys.all });
              queryClient.invalidateQueries({ queryKey: taskKeys.all });
            }
            if (event.entityId) {
              queryClient.invalidateQueries({ queryKey: proposalKeys.detail(event.entityId) });
              queryClient.invalidateQueries({ queryKey: proposalKeys.results(event.entityId) });
              queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(event.entityId) });
              queryClient.invalidateQueries({ queryKey: proposalKeys.ai(event.entityId) });
            }
            break;

          case SocketEvents.VOTE_CAST:
          case SocketEvents.VOTE_CHANGED: {
            const propId = (event.data as { proposalId?: string } | undefined)?.proposalId;
            queryClient.invalidateQueries({ queryKey: proposalKeys.all });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            if (propId) {
              queryClient.invalidateQueries({ queryKey: proposalKeys.results(propId) });
              queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(propId) });
            }
            break;
          }

          case SocketEvents.COMMENT_CREATED:
          case SocketEvents.COMMENT_UPDATED:
          case SocketEvents.COMMENT_DELETED:
          case SocketEvents.COMMENT_SENTIMENT_UPDATED: {
            const propId = (event.data as { proposalId?: string } | undefined)?.proposalId;
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            if (propId) {
              queryClient.invalidateQueries({ queryKey: proposalKeys.comments(propId) });
              queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(propId) });
            }
            break;
          }

          case SocketEvents.AI_ANALYSIS_COMPLETED:
          case SocketEvents.AI_ANALYSIS_FAILED:
          case SocketEvents.AI_SUGGESTION_GENERATED: {
            const propId =
              (event.data as { proposalId?: string } | undefined)?.proposalId ??
              event.entityId;
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            if (propId) {
              queryClient.invalidateQueries({ queryKey: proposalKeys.all });
              queryClient.invalidateQueries({ queryKey: proposalKeys.detail(propId) });
              queryClient.invalidateQueries({ queryKey: proposalKeys.ai(propId) });
              queryClient.invalidateQueries({ queryKey: proposalKeys.timeline(propId) });
            }
            break;
          }

          case SocketEvents.ANALYTICS_REPORT_GENERATED:
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            break;

          case SocketEvents.MEMBER_INVITED:
          case SocketEvents.MEMBER_JOINED:
          case SocketEvents.MEMBER_ROLE_UPDATED:
          case SocketEvents.MEMBER_REMOVED:
          case SocketEvents.MEMBER_SUBGROUPS_UPDATED:
            queryClient.invalidateQueries({ queryKey: orgKeys.members });
            queryClient.invalidateQueries({ queryKey: orgKeys.permissions });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            queryClient.invalidateQueries({ queryKey: chatKeys.rooms() });
            queryClient.invalidateQueries({ queryKey: chatKeys.unreadCount() });
            break;

          case SocketEvents.SUBGROUP_CREATED:
          case SocketEvents.SUBGROUP_UPDATED:
          case SocketEvents.SUBGROUP_DELETED:
            queryClient.invalidateQueries({ queryKey: orgKeys.subgroups });
            queryClient.invalidateQueries({ queryKey: orgKeys.members });
            queryClient.invalidateQueries({ queryKey: chatKeys.rooms() });
            queryClient.invalidateQueries({ queryKey: chatKeys.unreadCount() });
            break;

          case SocketEvents.ORGANIZATION_UPDATED:
            queryClient.invalidateQueries({ queryKey: orgKeys.current });
            queryClient.invalidateQueries({ queryKey: orgKeys.all });
            queryClient.invalidateQueries({ queryKey: chatKeys.rooms() });
            break;

          case SocketEvents.CHAT_MESSAGE_CREATED: {
            const payload = event.data as
              | { roomId?: string; message?: ChatMessage }
              | undefined;
            const roomId = payload?.roomId;
            if (roomId && payload?.message) {
              queryClient.setQueryData<InfiniteData<ChatMessagesPage>>(
                chatKeys.messages(roomId),
                (prev) => appendUniqueMessageToInfiniteData(prev, payload.message!),
              );
            }
            queryClient.invalidateQueries({ queryKey: chatKeys.rooms() });
            queryClient.invalidateQueries({ queryKey: chatKeys.unreadCount() });
            break;
          }

          case SocketEvents.CHAT_ROOMS_UPDATED:
          case SocketEvents.CHAT_ROOM_READ:
            queryClient.invalidateQueries({ queryKey: chatKeys.rooms() });
            queryClient.invalidateQueries({ queryKey: chatKeys.unreadCount() });
            break;

          case SocketEvents.CHAT_ACCESS_REVOKED: {
            const revokedRoomIds = new Set<string>(
              ((event.data as { roomIds?: string[] } | undefined)?.roomIds ?? []),
            );
            if (revokedRoomIds.size > 0) {
              queryClient.setQueryData<ChatRoomSummary[]>(
                chatKeys.rooms(),
                (rooms) => rooms?.filter((r) => !revokedRoomIds.has(r.id)),
              );
              revokedRoomIds.forEach((id) => {
                queryClient.removeQueries({ queryKey: chatKeys.messages(id) });
              });
            }
            queryClient.invalidateQueries({ queryKey: chatKeys.rooms() });
            queryClient.invalidateQueries({ queryKey: chatKeys.unreadCount() });
            break;
          }

          case SocketEvents.ATTACHMENT_UPLOADED:
          case SocketEvents.ATTACHMENT_DELETED:
            queryClient.invalidateQueries({ queryKey: ['attachments'] });
            break;

          case SocketEvents.SUBSCRIPTION_CREATED:
          case SocketEvents.SUBSCRIPTION_UPDATED:
          case SocketEvents.SUBSCRIPTION_CANCELED:
          case SocketEvents.INVOICE_PAID:
          case SocketEvents.INVOICE_FAILED:
            queryClient.invalidateQueries({ queryKey: ['billing'] });
            queryClient.invalidateQueries({ queryKey: ['analytics'] });
            break;
        }

        // Activity is a derived view of all domain events
        queryClient.invalidateQueries({ queryKey: ['activity'] });
      }

      socket.on('connect', handleConnect);
      socket.on('notification', handleDirectNotification);
      const eventTypes = Object.values(SocketEvents);
      eventTypes.forEach((eventType) => {
        socket.on(eventType, handleEvent);
      });

      cleanupSocket = () => {
        socket.off('connect', handleConnect);
        socket.off('notification', handleDirectNotification);
        eventTypes.forEach((eventType) => {
          socket.off(eventType, handleEvent);
        });
      };
    });

    return () => {
      cleanupSocket?.();
      unsubscribe();
    };
  }, [queryClient]);
}
