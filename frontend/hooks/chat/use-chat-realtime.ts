import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { useUIStore } from '@/lib/stores/ui-store';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useChatUIStore, TypingUser } from '@/lib/stores/chat-ui-store';
import { API_BASE_URL } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { SseLifecycleStatus, useSseLifecycle } from '@/hooks/useSseLifecycle';
import { appendMessageToCache, removeMessageFromCache } from './cache-reducers';
import {
  Message,
  ChatEvent,
  ConversationMember,
} from '@/types/chat';

const EMPTY_TYPING_USERS: TypingUser[] = [];

/**
 * Hook chuyên biệt trích xuất mảng typingUsers cho một conversationId cụ thể
 * Chỉ trigger re-render cho đúng component đăng ký tiêu thụ danh sách này (MessageBubbleList).
 */
export const useTypingUsers = (conversationId?: string | null) => {
  return useChatUIStore((state) =>
    conversationId ? state.typingUsers[conversationId] || EMPTY_TYPING_USERS : EMPTY_TYPING_USERS
  );
};

export interface UseChatRealtimeOptions {
  /**
   * Nếu true, hook sẽ subscribe mảng typingUsers trực tiếp và trả về typingUsers
   * Mặc định là false để tránh ép root component re-render khi có người gõ phím.
   */
  subscribeTyping?: boolean;
}

/**
 * Custom Hook lắng nghe tin nhắn thời gian thực qua Server-Sent Events (SSE)
 * tự động cập nhật cache của TanStack Query khi có tin mới hoặc tin bị xóa.
 * Sử dụng `useSseLifecycle` dùng chung cho vòng đời reconnect/visibility/online.
 */
export const useChatRealtime = (
  conversationId?: string,
  options?: UseChatRealtimeOptions,
) => {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const activeConversationIdRef = useRef<string | undefined>(conversationId);

  const setConnectionStatus = useUIStore((state) => state.setConnectionStatus);
  const setChatStatus = useUIStore((state) => state.setChatStatus);
  const setReconnectAttempt = useUIStore((state) => state.setReconnectAttempt);
  const reconnectTrigger = useUIStore((state) => state.reconnectTrigger);

  // Khi người dùng click chuyển cuộc trò chuyện: cập nhật ref và xóa typing indicator của phòng cũ
  // KHÔNG ngắt hay khởi tạo lại kết nối SSE vì đây là luồng toàn cục của User
  useEffect(() => {
    activeConversationIdRef.current = conversationId;
    if (conversationId) {
      useChatUIStore.getState().clearTypingUsers(conversationId);
    }
  }, [conversationId]);

  // Periodic cleanup of expired typing indicators (Receiver GC) and stale failed messages qua Zustand Store
  useEffect(() => {
    useChatUIStore.getState().cleanupStaleFailedMessages();
    const timer = setInterval(() => {
      useChatUIStore.getState().cleanupExpiredTypingUsers();
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const syncConversationQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversations() });
    if (activeConversationIdRef.current) {
      queryClient.invalidateQueries({
        queryKey: queryKeys.chat.messages(activeConversationIdRef.current),
      });
    }
  }, [queryClient]);

  const handleStatusChange = useCallback(
    (status: SseLifecycleStatus) => {
      setChatStatus(status);
      setConnectionStatus(status);
    },
    [setChatStatus, setConnectionStatus],
  );

  const handleBeforeConnect = useCallback(() => {
    setChatStatus('reconnecting');
  }, [setChatStatus]);

  const handleMessage = useCallback(
    (event: MessageEvent) => {
      try {
        const chatEvent = JSON.parse(event.data) as ChatEvent;

        if (chatEvent.type === 'message.created') {
          const newMessage = chatEvent.payload as Message;
          if (newMessage.conversationId === activeConversationIdRef.current) {
            queryClient.setQueryData<Message[]>(
              queryKeys.chat.messages(newMessage.conversationId),
              appendMessageToCache(newMessage),
            );
          }
          queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversations() });
        } else if (chatEvent.type === 'message.deleted') {
          const { id, conversationId: msgConversationId } = chatEvent.payload as {
            id: string;
            conversationId: string;
          };
          if (msgConversationId === activeConversationIdRef.current) {
            queryClient.setQueryData<Message[]>(
              queryKeys.chat.messages(msgConversationId),
              removeMessageFromCache(id),
            );
          }
          queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversations() });
        } else if (chatEvent.type === 'member.joined') {
          const { conversationId: joinedConvId, member } = chatEvent.payload as {
            conversationId: string;
            member: ConversationMember;
          };
          if (joinedConvId === activeConversationIdRef.current) {
            queryClient.setQueryData<ConversationMember[]>(
              queryKeys.chat.participants(joinedConvId),
              (old) => {
                if (!old) return [member];
                if (old.some((m) => m.id === member.id)) return old;
                return [...old, member];
              },
            );
          }
        } else if (chatEvent.type === 'member.left') {
          const { conversationId: leftConvId, userId } = chatEvent.payload as {
            conversationId: string;
            userId: string;
          };
          if (leftConvId === activeConversationIdRef.current) {
            queryClient.setQueryData<ConversationMember[]>(
              queryKeys.chat.participants(leftConvId),
              (old) => {
                if (!old) return [];
                return old.filter((m) => m.userId !== userId);
              },
            );
          }
        } else if (chatEvent.type === 'message.read') {
          const { conversationId: readConvId, userId, messageId, readAt } = chatEvent.payload as {
            conversationId: string;
            userId: string;
            messageId: string;
            readAt: string;
          };
          if (readConvId === activeConversationIdRef.current) {
            queryClient.setQueryData<ConversationMember[]>(
              queryKeys.chat.participants(readConvId),
              (old) => {
                if (!old) return [];
                return old.map((m) =>
                  m.userId === userId
                    ? { ...m, lastReadMessageId: messageId, lastReadAt: readAt }
                    : m,
                );
              },
            );
          }
        } else if (chatEvent.type === 'typing.start') {
          const { conversationId: typingConvId, userId, fullName } = chatEvent.payload as {
            conversationId: string;
            userId: string;
            fullName: string;
          };
          const currentUserId = useAuthStore.getState().user?.id;
          // TICKET-41.2: Bỏ qua tiếng vọng gõ phím của chính mình
          if (userId && userId !== currentUserId) {
            useChatUIStore.getState().addTypingUser(typingConvId, {
              userId,
              fullName,
              expiresAt: Date.now() + 6000,
            });
          }
        } else if (chatEvent.type === 'typing.stop') {
          const { conversationId: typingConvId, userId } = chatEvent.payload as {
            conversationId: string;
            userId: string;
          };
          useChatUIStore.getState().removeTypingUser(typingConvId, userId);
        } else if (chatEvent.type === 'unread_count') {
          queryClient.invalidateQueries({ queryKey: queryKeys.chat.unreadCount() });
        } else if (chatEvent.type === 'conversation.updated') {
          queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversations() });
          if ((chatEvent.payload as { conversationId: string })?.conversationId === activeConversationIdRef.current) {
            queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversation(activeConversationIdRef.current) });
          }
        }
      } catch (err) {
        console.error('Lỗi phân giải tin nhắn SSE:', err);
      }
    },
    [queryClient],
  );

  const handleCleanup = useCallback(() => {
    if (activeConversationIdRef.current) {
      useChatUIStore.getState().clearTypingUsers(activeConversationIdRef.current);
    }
    // Lazy-scoped: khi rời khỏi màn hình Chat, trả trạng thái chat về idle
    setChatStatus('idle');
    setConnectionStatus('connected');
    setReconnectAttempt(0);
  }, [setChatStatus, setConnectionStatus, setReconnectAttempt]);

  useSseLifecycle({
    url: `${API_BASE_URL}/conversations/stream`,
    reconnectTrigger,
    authKey: isAuthenticated,
    onBeforeConnect: handleBeforeConnect,
    onStatusChange: handleStatusChange,
    onAttemptChange: setReconnectAttempt,
    onOpen: syncConversationQueries,
    onMessage: handleMessage,
    onVisibleWhileConnected: syncConversationQueries,
    onCleanup: handleCleanup,
  });

  const subscribedTypingUsers = useTypingUsers(options?.subscribeTyping ? conversationId : undefined);
  return { typingUsers: subscribedTypingUsers };
};
