import { http, RequestOptions } from '@/lib/http-transport';
import {
  Conversation,
  Message,
  CreateConversationPayload,
  ConversationMember,
  AddParticipantsPayload,
  MarkReadPayload,
  ChatAttachment,
} from '@/types/chat';

export const chatService = {
  /**
   * Tải lên tệp đính kèm / hình ảnh cho tin nhắn chat
   */
  uploadAttachment: (file: File): Promise<ChatAttachment> => {
    const formData = new FormData();
    formData.append('file', file);
    return http.post<ChatAttachment>('/chat/upload', formData);
  },

  /**
   * API-CHAT-001: Lấy danh sách các cuộc hội thoại
   */
  getConversations: (options?: RequestOptions): Promise<Conversation[]> => {
    return http.get<Conversation[]>('/conversations', options);
  },

  /**
   * API-CHAT-002: Tạo cuộc hội thoại mới
   */
  createConversation: (data: CreateConversationPayload): Promise<Conversation> => {
    return http.post<Conversation>('/conversations', data);
  },

  /**
   * API-CHAT-003: Lấy chi tiết một cuộc hội thoại
   */
  getConversationDetail: (id: string, options?: RequestOptions): Promise<Conversation> => {
    return http.get<Conversation>(`/conversations/${id}`, options);
  },

  /**
   * Lấy lịch sử tin nhắn của cuộc hội thoại (Hỗ trợ phân trang limit 30 & con trỏ before)
   */
  getConversationMessages: (
    id: string,
    paramsOrOptions?: { limit?: number; before?: string } | RequestOptions,
    options?: RequestOptions,
  ): Promise<Message[]> => {
    let params: { limit?: number; before?: string } | undefined;
    let reqOptions: RequestOptions | undefined = options;

    if (
      paramsOrOptions &&
      ('limit' in paramsOrOptions || 'before' in paramsOrOptions)
    ) {
      params = paramsOrOptions as { limit?: number; before?: string };
    } else if (paramsOrOptions && 'signal' in paramsOrOptions) {
      reqOptions = paramsOrOptions as RequestOptions;
    }

    const queryParts: string[] = [];
    if (params?.limit) queryParts.push(`limit=${params.limit}`);
    if (params?.before)
      queryParts.push(`before=${encodeURIComponent(params.before)}`);
    const queryStr = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';

    return http.get<Message[]>(
      `/conversations/${id}/messages${queryStr}`,
      reqOptions,
    );
  },

  /**
   * Gửi tin nhắn vào cuộc hội thoại (Hỗ trợ clientMessageId chống gửi trùng & đính kèm tệp)
   */
  sendMessage: (
    id: string,
    content: string,
    clientMessageId?: string,
    attachments?: ChatAttachment[],
  ): Promise<Message> => {
    return http.post<Message>(`/conversations/${id}/messages`, {
      content,
      clientMessageId,
      attachments,
    });
  },

  /**
   * API-CHAT-004: Lấy cuộc hội thoại liên kết với hồ sơ tour
   */
  getDossierConversation: (dossierId: string, options?: RequestOptions): Promise<Conversation | null> => {
    return http.get<Conversation | null>(
      `/dossiers/${dossierId}/conversation`,
      options,
    );
  },

  /**
   * Xóa/Thu hồi tin nhắn
   */
  deleteMessage: (messageId: string): Promise<void> => {
    return http.delete<void>(`/messages/${messageId}`);
  },

  /**
   * Đánh dấu đã đọc tin nhắn (API-PARTICIPANT-001)
   */
  markAsRead: (conversationId: string, payload?: MarkReadPayload): Promise<unknown> => {
    return http.post<unknown>(`/conversations/${conversationId}/read`, payload || {});
  },

  /**
   * Lấy danh sách thành viên trong cuộc hội thoại (API-PARTICIPANT-002)
   */
  getParticipants: (conversationId: string, options?: RequestOptions): Promise<ConversationMember[]> => {
    return http.get<ConversationMember[]>(
      `/conversations/${conversationId}/participants`,
      options,
    );
  },

  /**
   * Thêm thành viên vào cuộc hội thoại (API-PARTICIPANT-003)
   */
  addParticipants: (conversationId: string, payload: AddParticipantsPayload): Promise<unknown> => {
    return http.post<unknown>(`/conversations/${conversationId}/participants`, payload);
  },

  /**
   * Xóa thành viên khỏi cuộc hội thoại (API-PARTICIPANT-004)
   */
  removeParticipant: (conversationId: string, userId: string): Promise<unknown> => {
    return http.delete<unknown>(`/conversations/${conversationId}/participants/${userId}`);
  },

  /**
   * Báo hiệu bắt đầu gõ phím (API-CHAT-005)
   */
  startTyping: (conversationId: string): Promise<void> => {
    return http.post<void>(`/conversations/${conversationId}/typing/start`);
  },

  /**
   * Báo hiệu dừng gõ phím (API-CHAT-006)
   */
  stopTyping: (conversationId: string): Promise<void> => {
    return http.post<void>(`/conversations/${conversationId}/typing/stop`);
  },
};
