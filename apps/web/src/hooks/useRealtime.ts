'use client';

import * as React from 'react';
import { io, Socket } from 'socket.io-client';
import { useAgencyStore } from '@/lib/store';
import { getAccessToken } from '@/lib/session';
import { api } from '@/lib/api';
import { mapConversation, mapMessage } from '@/lib/api-mappers';
import { Conversation } from '@/types';
import { useAudioAlert } from './useAudioAlert';

// Module-level singleton to avoid creating multiple WebSocket connections
// when multiple components or hooks invoke useRealtime / useSocket.
let sharedSocket: Socket | null = null;
let activeAccessToken: string | null = null;
let activeBusinessRoom: string | null = null;
let activeConversationRoom: string | null = null;

export function useRealtime() {
  const {
    addMessage,
    setSocketConnected,
    addNotification,
    isSocketConnected,
    selectedBusinessId,
    activeConversationId,
    updateConversation,
    setTypingStatus,
    applyChannelStatus,
  } = useAgencyStore();

  const { playAlertSound } = useAudioAlert();
  const [sessionVersion, setSessionVersion] = React.useState(0);

  React.useEffect(() => {
    const onSessionChange = () => setSessionVersion((version) => version + 1);
    window.addEventListener('agencybot:session-changed', onSessionChange);
    return () => window.removeEventListener('agencybot:session-changed', onSessionChange);
  }, []);

  // Initialize or maintain socket singleton
  React.useEffect(() => {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:3001';
    const accessToken = getAccessToken();

    if (!accessToken) {
      sharedSocket?.disconnect();
      sharedSocket = null;
      activeAccessToken = null;
      activeBusinessRoom = null;
      activeConversationRoom = null;
      setSocketConnected(false);
      return;
    }

    if (sharedSocket && activeAccessToken === accessToken) return;
    if (sharedSocket) {
      sharedSocket.disconnect();
      sharedSocket = null;
    }
    activeAccessToken = accessToken;

    if (!sharedSocket) {
      try {
        sharedSocket = io(socketUrl, {
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 5000,
          timeout: 20000,
          autoConnect: true,
          auth: { token: accessToken },
        });

        // Connection lifecycle handlers
        sharedSocket.on('connect', () => {
          setSocketConnected(true);

          // Re-join active tenant room upon (re)connect
          if (activeBusinessRoom) {
            sharedSocket?.emit('join_business_room', { businessId: activeBusinessRoom });
          }
          // Re-join active conversation room upon (re)connect
          if (activeConversationRoom) {
            sharedSocket?.emit('join_conversation_room', { conversationId: activeConversationRoom });
          }
        });

        sharedSocket.on('disconnect', (reason) => {
          setSocketConnected(false);
        });

        sharedSocket.on('connect_error', () => {
          setSocketConnected(false);
        });

        sharedSocket.on('reconnect', () => {
          setSocketConnected(true);
          if (activeBusinessRoom) {
            sharedSocket?.emit('join_business_room', { businessId: activeBusinessRoom });
          }
          if (activeConversationRoom) {
            sharedSocket?.emit('join_conversation_room', { conversationId: activeConversationRoom });
          }
        });

        // 1. Listen for incoming messages from WhatsApp/Instagram
        sharedSocket.on('new_message', (payload: any) => {
          if (!payload) return;
          const rawMessage = payload.message || payload;
          const targetConversationId = String(payload.conversationId || rawMessage.conversationId || '');
          if (!targetConversationId || !rawMessage.id) return;

          addMessage(targetConversationId, mapMessage(rawMessage, targetConversationId));
          playAlertSound('message');
        });

        // 2. Listen for AI escalation to human takeover (both event names for full gateway compatibility)
        const handleTakeover = (payload: {
          conversationId: string;
          customerName?: string;
          reason?: string;
          businessId?: string;
          action?: 'takeover' | 'release';
          releasedAt?: string;
        }) => {
          if (!payload?.conversationId) return;
          const wasReleased = payload.action === 'release' || Boolean(payload.releasedAt);
          updateConversation(payload.conversationId, {
            status: wasReleased ? 'AI_ACTIVE' : 'HUMAN_TAKEOVER',
            takeoverReason: wasReleased ? undefined : payload.reason || 'Escalation triggered by AI',
          });
          if (wasReleased) return;

          playAlertSound('takeover');
          addNotification({
            id: `takeover-${payload.conversationId}-${Date.now()}`,
            title: 'Human takeover required',
            message: `${payload.customerName || 'Customer'}: ${payload.reason || 'Escalation triggered by AI'}`,
            type: 'takeover',
            timestamp: new Date().toISOString(),
            read: false,
            linkUrl: `/conversations?id=${payload.conversationId}`,
          });
        };

        sharedSocket.on('human_takeover_alert', handleTakeover);
        sharedSocket.on('takeover_required', handleTakeover);

        // 3. Listen for conversation updates
        sharedSocket.on('conversation_updated', (rawConversation: any) => {
          if (!rawConversation?.id) return;
          const mapped = mapConversation(rawConversation);
          const state = useAgencyStore.getState();
          const current = state.conversations.find((conversation) => conversation.id === mapped.id);
          if (!current) {
            state.replaceConversations([mapped, ...state.conversations]);
            return;
          }
          updateConversation(mapped.id, {
            ...mapped,
            lastMessage: mapped.lastMessage.content ? mapped.lastMessage : current.lastMessage,
          });
        });

        // 4. Listen for typing indicators
        sharedSocket.on(
          'typing_indicator',
          (data: { conversationId: string; sender: string; isTyping: boolean }) => {
            if (data && data.conversationId) {
              setTypingStatus(data.conversationId, data.sender || 'Customer', Boolean(data.isTyping));
            }
          }
        );

        // 5. Listen for channel connection status changes
        sharedSocket.on('channel_status_changed', (channel: any) => {
          if (!channel?.businessId || !channel?.type) return;
          applyChannelStatus(channel.businessId, channel);
        });
      } catch (err) {
        // Log gracefully without crashing Next.js SSR/hydration
        console.warn('Realtime Socket.IO initialization skipped or deferred:', err);
      }
    }
  }, [
    addMessage,
    setSocketConnected,
    addNotification,
    playAlertSound,
    selectedBusinessId,
    updateConversation,
    setTypingStatus,
    applyChannelStatus,
    sessionVersion,
  ]);

  // Synchronize Tenant Room joining when selectedBusinessId changes
  React.useEffect(() => {
    if (!sharedSocket) return;

    const newBusinessId = selectedBusinessId !== 'ALL' ? selectedBusinessId : null;

    if (activeBusinessRoom && activeBusinessRoom !== newBusinessId) {
      sharedSocket.emit('leave_business_room', { businessId: activeBusinessRoom });
    }

    if (newBusinessId && newBusinessId !== activeBusinessRoom) {
      if (sharedSocket.connected) {
        sharedSocket.emit('join_business_room', { businessId: newBusinessId });
      }
    }

    activeBusinessRoom = newBusinessId;
  }, [selectedBusinessId]);

  // Synchronize Conversation Room joining when activeConversationId changes
  React.useEffect(() => {
    if (!sharedSocket) return;

    if (activeConversationRoom && activeConversationRoom !== activeConversationId) {
      sharedSocket.emit('leave_conversation_room', { conversationId: activeConversationRoom });
    }

    if (activeConversationId && activeConversationId !== activeConversationRoom) {
      if (sharedSocket.connected) {
        sharedSocket.emit('join_conversation_room', { conversationId: activeConversationId });
      }
    }

    activeConversationRoom = activeConversationId;
  }, [activeConversationId]);

  // Persist replies through REST so delivery failures are visible and messages are durable.
  const sendMessageOverSocket = React.useCallback(
    async (conversationId: string, content: string, agentName: string = 'Support Agent'): Promise<boolean> => {
      const state = useAgencyStore.getState();
      const businessId = state.conversations.find((conversation) => conversation.id === conversationId)?.businessId;
      try {
        const saved = await api.sendMessage(conversationId, content, agentName, businessId);
        const mapped = mapMessage(saved, conversationId);
        addMessage(conversationId, mapped);
        return mapped.status !== 'failed';
      } catch (error) {
        console.error('Could not send conversation reply', error);
        return false;
      }
    },
    [addMessage]
  );

  // Send typing indicator helper
  const sendTypingIndicator = React.useCallback(
    (conversationId: string, isTyping: boolean, sender: string = 'Support Agent') => {
      if (sharedSocket && sharedSocket.connected) {
        sharedSocket.emit('typing_indicator', {
          conversationId,
          sender,
          isTyping,
        });
      }
    },
    []
  );

  // Manual room joining helpers if needed explicitly by pages
  const joinTenantRoom = React.useCallback((businessId: string) => {
    if (sharedSocket && sharedSocket.connected && businessId) {
      sharedSocket.emit('join_business_room', { businessId });
    }
  }, []);

  const leaveTenantRoom = React.useCallback((businessId: string) => {
    if (sharedSocket && sharedSocket.connected && businessId) {
      sharedSocket.emit('leave_business_room', { businessId });
    }
  }, []);

  const joinConversationRoom = React.useCallback((conversationId: string) => {
    if (sharedSocket && sharedSocket.connected && conversationId) {
      sharedSocket.emit('join_conversation_room', { conversationId });
    }
  }, []);

  const leaveConversationRoom = React.useCallback((conversationId: string) => {
    if (sharedSocket && sharedSocket.connected && conversationId) {
      sharedSocket.emit('leave_conversation_room', { conversationId });
    }
  }, []);

  return {
    isConnected: isSocketConnected,
    socket: sharedSocket,
    sendMessageOverSocket,
    sendTypingIndicator,
    joinTenantRoom,
    leaveTenantRoom,
    joinConversationRoom,
    leaveConversationRoom,
  };
}
