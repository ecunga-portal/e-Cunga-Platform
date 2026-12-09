import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, getToken, type UploadedMedia } from '../api/client.ts';

/** Shapes mirror the chat controller responses. */
export interface ChatThread {
  id: string;
  peerUserId: string;
  peerName: string;
  peerRole: string;
  lastPreview: string;
  lastMessageAt: string;
}

export type ChatMedia = Omit<UploadedMedia, 'secure_url'>;

export interface ChatReaction {
  userId: string;
  emoji: string;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  body: string;
  media: ChatMedia[];
  replyToId: string | null;
  replyToSnapshot: { messageId: string; senderName: string; bodySnippet: string } | null;
  reactions: ChatReaction[];
  editedAt: string | null;
  createdAt: string;
}

export interface OpenThreadResponse {
  threadId: string;
  peer: { id: string; fullName: string; role: string };
}

interface NewChatMessage {
  body?: string;
  replyToId?: string | null;
  media?: ChatMedia[];
}

export function usePortalChat(enabled: boolean) {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadThreads = useCallback(async () => {
    if (!enabled || !getToken()) return;
    setThreadsLoading(true);
    try {
      const data = await apiFetch<{ threads?: ChatThread[] }>('/chat/threads');
      setThreads(data.threads || []);
    } catch {
      setThreads([]);
    } finally {
      setThreadsLoading(false);
    }
  }, [enabled]);

  const loadMessages = useCallback(
    async (threadId: string | null) => {
      if (!enabled || !getToken() || !threadId) return;
      setMessagesLoading(true);
      try {
        const data = await apiFetch<{ messages?: ChatMessage[] }>(`/chat/threads/${encodeURIComponent(threadId)}/messages`);
        setMessages(data.messages || []);
      } catch {
        setMessages([]);
      } finally {
        setMessagesLoading(false);
      }
    },
    [enabled]
  );

  useEffect(() => {
    if (!enabled) {
      setThreads([]);
      setActiveThreadId(null);
      setMessages([]);
      return;
    }
    loadThreads();
  }, [enabled, loadThreads]);

  useEffect(() => {
    if (!enabled) return;
    if (threadsLoading) return;
    if (!threads.length) {
      setActiveThreadId(null);
      setMessages([]);
      return;
    }
    setActiveThreadId((prev) => {
      if (prev && threads.some((t) => t.id === prev)) return prev;
      return threads[0].id;
    });
  }, [enabled, threadsLoading, threads]);

  useEffect(() => {
    if (!enabled || !activeThreadId) {
      setMessages([]);
      return;
    }
    loadMessages(activeThreadId);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(() => loadMessages(activeThreadId), 12000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [enabled, activeThreadId, loadMessages]);

  const openThreadWithPeer = useCallback(
    async (peerUserId: string) => {
      const data = await apiFetch<OpenThreadResponse>('/chat/threads/open', {
        method: 'POST',
        body: JSON.stringify({ peerUserId }),
      });
      await loadThreads();
      setActiveThreadId(data.threadId);
      return data;
    },
    [loadThreads]
  );

  const sendChatMessage = useCallback(
    async ({ body, replyToId, media }: NewChatMessage) => {
      if (!activeThreadId) throw new Error('No thread selected.');
      await apiFetch(`/chat/threads/${encodeURIComponent(activeThreadId)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, replyToId, media }),
      });
      await loadMessages(activeThreadId);
      await loadThreads();
    },
    [activeThreadId, loadMessages, loadThreads]
  );

  const editChatMessage = useCallback(
    async (messageId: string, body: string) => {
      await apiFetch(`/chat/messages/${encodeURIComponent(messageId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ body }),
      });
      if (activeThreadId) await loadMessages(activeThreadId);
    },
    [activeThreadId, loadMessages]
  );

  const toggleReaction = useCallback(async (messageId: string, emoji: string) => {
    const data = await apiFetch<{ reactions: ChatReaction[] }>(`/chat/messages/${encodeURIComponent(messageId)}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions: data.reactions } : m)));
  }, []);

  return {
    threads,
    threadsLoading,
    activeThreadId,
    setActiveThreadId,
    messages,
    messagesLoading,
    loadThreads,
    loadMessages,
    openThreadWithPeer,
    sendChatMessage,
    editChatMessage,
    toggleReaction,
  };
}
