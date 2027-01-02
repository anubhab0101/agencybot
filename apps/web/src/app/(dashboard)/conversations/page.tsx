'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import {
  MessageSquare,
  Search,
  Filter,
  Bot,
  AlertTriangle,
  UserCheck,
  Send,
  Paperclip,
  Tag,
  Clock,
  ChevronLeft,
  Info,
  CheckCheck,
  Check,
  X,
} from 'lucide-react';
import { useAgencyStore } from '@/lib/store';
import { api } from '@/lib/api';
import { useRealtime } from '@/hooks/useRealtime';
import { useAudioAlert } from '@/hooks/useAudioAlert';
import { Avatar } from '@/ui/Avatar';
import { ConversationAttachment } from '@/ui/ConversationAttachment';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Alert } from '@/ui/Alert';
import { Input } from '@/ui/Input';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { ChannelType, ConversationStatus } from '@/types';
import { formatRelativeTime } from '@/lib/utils';
import { Skeleton } from '@/ui/Skeleton';

function ConversationsContent() {
  const searchParams = useSearchParams();
  const requestedId = searchParams.get('id');
  const requestedStatus = searchParams.get('status') as ConversationStatus | null;

  const {
    conversations,
    activeConversationId,
    setActiveConversationId,
    messages,
    messageLoad,
    addMessage,
    takeoverConversation,
    releaseToAi,
    channelFilter,
    setChannelFilter,
    statusFilter,
    setStatusFilter,
    searchFilter,
    setSearchFilter,
    selectedBusinessId,
    typingStatus,
    dataLoad,
  } = useAgencyStore();

  const { sendMessageOverSocket, sendTypingIndicator } = useRealtime();
  const { playAlertSound } = useAudioAlert();

  const [inputMessage, setInputMessage] = React.useState('');
  const [sendError, setSendError] = React.useState('');
  const [conversationActionError, setConversationActionError] = React.useState('');
  const [isConversationActionPending, setIsConversationActionPending] = React.useState(false);
  const [isSendingDocument, setIsSendingDocument] = React.useState(false);
  const [isMarkingWon, setIsMarkingWon] = React.useState(false);
  const [wonNotice, setWonNotice] = React.useState('');
  const documentInputRef = React.useRef<HTMLInputElement | null>(null);
  const [isSending, setIsSending] = React.useState(false);
  const [mobileShowChat, setMobileShowChat] = React.useState(Boolean(requestedId));
  const [showContextSheet, setShowContextSheet] = React.useState(false);
  const messagesEndRef = React.useRef<HTMLDivElement>(null);
  const typingTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);

  // Set initial filters or pre-selected conversation if provided in URL params
  React.useEffect(() => {
    if (requestedId && conversations.some((c) => c.id === requestedId)) {
      if (activeConversationId !== requestedId) {
        setActiveConversationId(requestedId);
      }
      setMobileShowChat(true);
    }
    if (requestedStatus && statusFilter !== requestedStatus) {
      setStatusFilter(requestedStatus);
    }
  }, [
    requestedId,
    requestedStatus,
    conversations,
    activeConversationId,
    statusFilter,
    setActiveConversationId,
    setStatusFilter,
  ]);

  // Scroll to bottom on message update
  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeConversationId]);

  // Filter conversations based on store states
  const filteredConversations = conversations.filter((conv) => {
    // Business filter
    if (selectedBusinessId !== 'ALL' && conv.businessId !== selectedBusinessId) {
      return false;
    }
    // Channel filter
    if (channelFilter !== 'ALL' && conv.channel !== channelFilter) {
      return false;
    }
    // Status filter
    if (statusFilter !== 'ALL' && conv.status !== statusFilter) {
      return false;
    }
    // Search query
    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase();
      const matchName = conv.customer.name.toLowerCase().includes(q);
      const matchHandle = conv.customer.phoneOrHandle.toLowerCase().includes(q);
      const matchMsg = conv.lastMessage.content.toLowerCase().includes(q);
      if (!matchName && !matchHandle && !matchMsg) return false;
    }
    return true;
  });

  const activeConversation =
    filteredConversations.find((conversation) => conversation.id === activeConversationId) || filteredConversations[0] || null;

  const activeMessages = activeConversation ? messages[activeConversation.id] || [] : [];
  const activeTyping = activeConversation ? typingStatus[activeConversation.id] : null;

  const handleSendMessage = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!inputMessage.trim() || !activeConversation || isSending) return;

    setSendError('');
    setIsSending(true);
    try {
      if (activeConversation.status !== 'HUMAN_TAKEOVER') {
        await takeoverConversation(activeConversation.id, 'Agency Operator');
        playAlertSound('takeover');
      }
      const sent = await sendMessageOverSocket(activeConversation.id, inputMessage.trim(), 'Agency Support');
      if (sent) setInputMessage('');
      else setSendError('The reply could not be sent. Check the channel connection and try again.');
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Could not take over this conversation before replying.');
    } finally {
      sendTypingIndicator(activeConversation.id, false);
      setIsSending(false);
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setInputMessage(event.target.value);
    setSendError('');
    if (activeConversation) {
      sendTypingIndicator(activeConversation.id, true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        sendTypingIndicator(activeConversation.id, false);
      }, 2000);
    }
  };

  const handleTakeoverClick = async () => {
    if (!activeConversation || isConversationActionPending) return;
    setConversationActionError('');
    setIsConversationActionPending(true);
    try {
      if (activeConversation.status === 'HUMAN_TAKEOVER') {
        await releaseToAi(activeConversation.id);
      } else {
        await takeoverConversation(activeConversation.id, 'Agency Operator');
        playAlertSound('takeover');
      }
    } catch (error) {
      setConversationActionError(error instanceof Error ? error.message : 'Could not update conversation control.');
    } finally {
      setIsConversationActionPending(false);
    }
  };

  const handleDocumentSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConversation) return;
    if (activeConversation.channel !== 'WHATSAPP') {
      setSendError('Sending PDF/documents is currently supported on WhatsApp chats.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setSendError('File must be smaller than 15 MB.');
      return;
    }
    const targetNumber = activeConversation.customer.phoneOrHandle;
    if (!targetNumber) {
      setSendError('Customer WhatsApp handle is unavailable.');
      return;
    }
    setSendError('');
    setIsSendingDocument(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      await api.whatsAppSendDocument(
        {
          number: targetNumber,
          documentBase64: base64,
          fileName: file.name,
          mimetype: file.type || 'application/pdf',
          caption: inputMessage.trim() || undefined,
        },
        activeConversation.businessId,
      );
      setInputMessage('');
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Could not send document.');
    } finally {
      setIsSendingDocument(false);
    }
  };

  const handleMarkWon = async () => {
    if (!activeConversation || isMarkingWon) return;
    setIsMarkingWon(true);
    setWonNotice('');
    setConversationActionError('');
    try {
      const res = await api.markConversationWon(activeConversation.id, activeConversation.businessId);
      setWonNotice(`Saved as winning reference chat (${res.totalWonChats} saved).`);
      window.setTimeout(() => setWonNotice(''), 3500);
    } catch (error) {
      setConversationActionError(error instanceof Error ? error.message : 'Could not mark conversation as won.');
    } finally {
      setIsMarkingWon(false);
    }
  };

  const renderCustomerContextPanel = () => {
    if (!activeConversation) return null;
    return (
      <div className="space-y-4">
        <div className="border-b border-slate-800 pb-3 text-center">
          <Avatar
            src={activeConversation.customer.avatar}
            fallback={activeConversation.customer.name}
            channelBadge={activeConversation.channel}
            size="xl"
            className="mx-auto mb-2"
          />
          <h3 className="text-sm font-bold text-white">{activeConversation.customer.name}</h3>
          <p className="text-xs text-slate-400">{activeConversation.customer.phoneOrHandle || 'Contact handle unavailable'}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-1">
            {activeConversation.customer.tags.map((tag) => (
              <Badge key={tag} variant="secondary" size="sm" className="text-[10px]">
                <Tag className="mr-1 h-2.5 w-2.5" /> {tag}
              </Badge>
            ))}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-slate-400">Channel</span>
            <span className="font-medium text-slate-200">{activeConversation.channel}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Preferred language</span>
            <span className="font-medium text-slate-200">{activeConversation.customer.language || 'Not provided'}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <ErrorBoundary fallbackTitle="Chat Console Error" fallbackMessage="Could not load the live chat interface. Please click retry.">
      <div className="h-[calc(100vh-7rem)] w-full min-w-0 flex flex-col rounded-2xl border border-slate-800 bg-slate-950/80 overflow-hidden shadow-2xl backdrop-blur-md">
        {conversationActionError && <Alert variant="destructive" title="Conversation update failed">{conversationActionError}</Alert>}
        {wonNotice && <Alert variant="success" title="Winning chat captured">{wonNotice}</Alert>}
        {sendError && <Alert variant="destructive" title="Message not sent">{sendError}</Alert>}
        {/* 3-Pane WhatsApp/Instagram Style Interface */}
        <div className="flex-1 min-w-0 min-h-0 flex overflow-hidden relative">
          {/* ============================================================== */}
          {/* LEFT PANE: Conversation List, Search, Filters                 */}
          {/* ============================================================== */}
          <div
            className={`w-full md:w-72 lg:w-80 min-w-0 border-r border-slate-800 flex flex-col bg-slate-950 shrink-0 ${
              mobileShowChat ? 'hidden md:flex' : 'flex'
            }`}
          >
            {/* Header & Search */}
            <div className="p-3.5 border-b border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-white text-base flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-400" />
                  Live Channels
                </h2>
                <span className="text-xs text-slate-400 font-medium">
                  {filteredConversations.length} active
                </span>
              </div>

              <Input
                icon={<Search className="w-4 h-4 text-slate-500" />}
                placeholder="Search contact, phone, or msg..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="h-8 text-xs bg-slate-900"
              />

              {/* Filter Pills */}
              <div className="flex flex-col gap-2 pt-1">
                {/* Channel Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto text-[11px]">
                  <button
                    onClick={() => setChannelFilter('ALL')}
                    className={`px-2 py-0.5 rounded-full border transition-colors ${
                      channelFilter === 'ALL'
                        ? 'bg-slate-800 text-white border-slate-700 font-semibold'
                        : 'text-slate-400 border-transparent hover:bg-slate-900'
                    }`}
                  >
                    All Channels
                  </button>
                  <button
                    onClick={() => setChannelFilter('WHATSAPP')}
                    className={`px-2 py-0.5 rounded-full border flex items-center gap-1 transition-colors ${
                      channelFilter === 'WHATSAPP'
                        ? 'bg-[#25D366]/20 text-[#25D366] border-[#25D366]/40 font-semibold'
                        : 'text-slate-400 border-transparent hover:bg-slate-900'
                    }`}
                  >
                    WhatsApp
                  </button>
                  <button
                    onClick={() => setChannelFilter('INSTAGRAM')}
                    className={`px-2 py-0.5 rounded-full border flex items-center gap-1 transition-colors ${
                      channelFilter === 'INSTAGRAM'
                        ? 'bg-[#E1306C]/20 text-[#E1306C] border-[#E1306C]/40 font-semibold'
                        : 'text-slate-400 border-transparent hover:bg-slate-900'
                    }`}
                  >
                    Instagram
                  </button>
                </div>

                {/* Status Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto text-[11px]">
                  <button
                    onClick={() => setStatusFilter('ALL')}
                    className={`px-2 py-0.5 rounded-full border transition-colors ${
                      statusFilter === 'ALL'
                        ? 'bg-slate-800 text-white border-slate-700 font-semibold'
                        : 'text-slate-400 border-transparent hover:bg-slate-900'
                    }`}
                  >
                    All Status
                  </button>
                  <button
                    onClick={() => setStatusFilter('AI_ACTIVE')}
                    className={`px-2 py-0.5 rounded-full border flex items-center gap-1 transition-colors ${
                      statusFilter === 'AI_ACTIVE'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-semibold'
                        : 'text-slate-400 border-transparent hover:bg-slate-900'
                    }`}
                  >
                    <Bot className="w-3 h-3 text-emerald-400" /> AI Active
                  </button>
                  <button
                    onClick={() => setStatusFilter('HUMAN_TAKEOVER')}
                    className={`px-2 py-0.5 rounded-full border flex items-center gap-1 transition-colors ${
                      statusFilter === 'HUMAN_TAKEOVER'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-semibold'
                        : 'text-slate-400 border-transparent hover:bg-slate-900'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3 text-rose-400" /> Takeovers
                  </button>
                </div>
              </div>
            </div>

            {/* Conversation List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-850/60">
              {filteredConversations.length === 0 && (dataLoad.conversations.status === 'idle' || dataLoad.conversations.status === 'loading') ? (
                <div aria-label="Loading conversation list" className="space-y-4 p-4" aria-busy="true">{[0, 1, 2, 3, 4].map((row) => <div key={row} className="flex gap-3"><Skeleton className="h-10 w-10 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-32" /><Skeleton className="h-3 w-full bg-slate-900" /><Skeleton className="h-3 w-24 bg-slate-900" /></div></div>)}</div>
              ) : filteredConversations.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {dataLoad.conversations.status === 'error'
                    ? dataLoad.conversations.error || 'Could not load conversations.'
                    : 'No conversations match current filters.'}
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isSelected = activeConversation?.id === conv.id;
                  const isTakeover = conv.status === 'HUMAN_TAKEOVER';

                  return (
                    <div
                      key={conv.id}
                      onClick={() => {
                        setActiveConversationId(conv.id);
                        setMobileShowChat(true);
                      }}
                      className={`p-3.5 flex items-start gap-3 cursor-pointer transition-colors relative select-none ${
                        isSelected
                          ? 'bg-slate-900/90 border-l-4 border-l-emerald-500'
                          : 'hover:bg-slate-900/40 border-l-4 border-l-transparent'
                      }`}
                    >
                      <Avatar
                        src={conv.customer.avatar}
                        fallback={conv.customer.name}
                        channelBadge={conv.channel}
                        size="md"
                        online={true}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-xs sm:text-sm font-semibold text-white truncate">
                            {conv.customer.name}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                            {formatRelativeTime(conv.lastMessage.timestamp)}
                          </span>
                        </div>

                        <div className="text-[11px] text-emerald-400/90 font-medium truncate mb-1">
                          {conv.businessName}
                        </div>

                        <p className="text-xs text-slate-300 truncate">
                          {conv.lastMessage.mediaType === 'image' && '📷 [Image] '}
                          {conv.lastMessage.mediaType === 'audio' && '🎤 [Voice Note] '}
                          {conv.lastMessage.content}
                        </p>

                        <div className="flex items-center justify-between mt-2 pt-1 border-t border-slate-850">
                          {isTakeover ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-400 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/30 animate-pulse">
                              <AlertTriangle className="w-2.5 h-2.5" /> Human Takeover
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                              <Bot className="w-2.5 h-2.5" /> AI Autopilot
                            </span>
                          )}

                          {conv.unreadCount > 0 && (
                            <span className="w-4 h-4 rounded-full bg-emerald-500 text-slate-950 font-bold text-[10px] flex items-center justify-center">
                              {conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* ============================================================== */}
          {/* CENTER PANE: Active Chat Window & Live Messaging              */}
          {/* ============================================================== */}
          {activeConversation ? (
            <div
              className={`flex-1 min-w-0 min-h-0 flex flex-col bg-slate-900/40 relative ${
                !mobileShowChat ? 'hidden md:flex' : 'flex'
              }`}
            >
              {/* Chat Top Header */}
              <div className="h-16 px-4 sm:px-6 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between z-10">
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* Mobile Back Button */}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setMobileShowChat(false)}
                    className="md:hidden text-slate-400 hover:text-white shrink-0 p-1"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </Button>

                  <Avatar
                    src={activeConversation.customer.avatar}
                    fallback={activeConversation.customer.name}
                    channelBadge={activeConversation.channel}
                    size="md"
                  />
                  <div className="flex flex-col truncate">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white text-sm sm:text-base truncate">
                        {activeConversation.customer.name}
                      </span>
                      <Badge
                        variant={activeConversation.channel === 'WHATSAPP' ? 'whatsapp' : 'instagram'}
                        size="sm"
                      >
                        {activeConversation.customer.phoneOrHandle}
                      </Badge>
                    </div>
                    <span className="text-xs text-slate-400 truncate">
                      Client: {activeConversation.businessName} • Lang: {activeConversation.customer.language}
                    </span>
                  </div>
                </div>

                {/* Status, Context Toggle & Takeover Action Button */}
                <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                  {/* Tablet & Laptop Info drawer button */}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setShowContextSheet(!showContextSheet)}
                    className="2xl:hidden text-slate-400 hover:text-white hover:bg-slate-850"
                    title="Toggle customer details & notes"
                  >
                    <Info className="w-4 h-4 text-slate-300" />
                  </Button>

                  <Button
                    onClick={() => void handleMarkWon()}
                    disabled={isMarkingWon}
                    variant="outline"
                    size="sm"
                    className="text-xs font-semibold border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/40"
                    title="Save this successful chat as an AI sales reference example"
                  >
                    {isMarkingWon ? 'Saving…' : '🏆 Won'}
                  </Button>

                  {activeConversation.status === 'HUMAN_TAKEOVER' ? (
                    <Button
                      onClick={() => void handleTakeoverClick()}
                      disabled={isConversationActionPending}
                      variant="emerald"
                      size="sm"
                      className="shadow-sm text-xs font-semibold"
                    >
                      <Bot className="w-4 h-4 mr-1.5" />
                      🤖 <span className="hidden sm:inline">Release to </span>AI
                    </Button>
                  ) : (
                    <Button
                      onClick={() => void handleTakeoverClick()}
                      disabled={isConversationActionPending}
                      variant="destructive"
                      size="sm"
                      className="shadow-sm text-xs font-semibold animate-pulse-subtle"
                    >
                      <AlertTriangle className="w-4 h-4 mr-1.5" />
                      🚨 <span className="hidden sm:inline">Take Over </span>Chat
                    </Button>
                  )}
                </div>
              </div>

              {/* Takeover Status Banner */}
              {activeConversation.status === 'HUMAN_TAKEOVER' && (
                <div className="bg-rose-950/50 border-b border-rose-800/60 px-4 py-2 flex items-center justify-between text-xs text-rose-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>
                      <strong className="text-white">Human Takeover Active:</strong> AI replies are paused. Operator {activeConversation.assignedAgent || 'Agency Staff'} is currently responding.
                    </span>
                  </div>
                  <span className="text-[11px] text-rose-300 font-medium hidden sm:inline">
                    {activeConversation.takeoverReason}
                  </span>
                </div>
              )}

              {/* Chat Message Scroll Window */}
              <div aria-busy={activeMessages.length === 0 && (!messageLoad[activeConversation.id] || messageLoad[activeConversation.id]?.status === 'loading')} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {activeMessages.length === 0 && (!messageLoad[activeConversation.id] || messageLoad[activeConversation.id]?.status === 'loading') ? (
                  <div aria-label="Loading messages" className="space-y-4">
                    <Skeleton className="h-14 w-2/3 rounded-2xl" />
                    <Skeleton className="ml-auto h-16 w-1/2 rounded-2xl" />
                    <Skeleton className="h-12 w-1/2 rounded-2xl" />
                  </div>
                ) : activeMessages.length === 0 && messageLoad[activeConversation.id]?.status === 'error' ? (
                  <p role="alert" className="text-center text-xs text-rose-300">{messageLoad[activeConversation.id]?.error || 'Could not load messages.'}</p>
                ) : activeMessages.length === 0 ? null : activeMessages.map((msg) => {
                  const isCustomer = msg.sender === 'CUSTOMER';
                  const isAi = msg.sender === 'AI';
                  const isAgent = msg.sender === 'AGENT';

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'} animate-fade-in`}
                    >
                      {/* Sender Identity Tag */}
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1 px-1">
                        {isCustomer && <span>{activeConversation.customer.name}</span>}
                        {isAi && (
                          <span className="text-emerald-400 font-semibold flex items-center gap-1">
                            <Bot className="w-3 h-3" /> AI Concierge
                          </span>
                        )}
                        {isAgent && (
                          <span className="text-sky-400 font-semibold flex items-center gap-1">
                            <UserCheck className="w-3 h-3" /> Support Agent
                          </span>
                        )}
                        <span>• {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>

                      {/* Bubble */}
                      <div
                        className={`relative max-w-sm sm:max-w-md md:max-w-lg rounded-2xl p-3.5 text-xs sm:text-sm shadow-md ${
                          isCustomer
                            ? 'bg-slate-800/90 text-slate-100 rounded-tl-none border border-slate-700/60'
                            : isAi
                            ? 'bg-emerald-950/40 text-emerald-100 rounded-tr-none border border-emerald-500/40'
                            : 'bg-emerald-600 text-white rounded-tr-none shadow-emerald-950/50'
                        }`}
                      >
                        {/* Media Image Attachment */}
                        {msg.mediaType === 'image' && msg.mediaUrl && (
                          <div className="mb-2 rounded-lg overflow-hidden border border-slate-700">
                            <ConversationAttachment kind="image" mediaUrl={msg.mediaUrl} messageId={msg.id}
                              conversationId={activeConversation.id} businessId={activeConversation.businessId} />
                          </div>
                        )}

                        {/* Media Audio Attachment */}
                        {msg.mediaType === 'audio' && (
                          <div className="mb-2 rounded-lg border border-slate-700/60 bg-slate-950/50 p-2">
                            {msg.mediaUrl ? (
                              <ConversationAttachment kind="audio" mediaUrl={msg.mediaUrl} messageId={msg.id}
                                conversationId={activeConversation.id} businessId={activeConversation.businessId} />
                            ) : (
                              <span className="text-xs text-slate-400">Audio attachment URL unavailable</span>
                            )}
                          </div>
                        )}

                        {/* Text content (hide bare placeholder labels when actual media renders) */}
                        {!(msg.mediaUrl && /^\[(IMAGE|AUDIO|VIDEO|DOCUMENT)\]$/i.test((msg.content || '').trim())) && (
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                        )}

                        {/* AI Reasoning Metadata Footer */}
                        {isAi && msg.aiMetadata && (
                          <div className="mt-2 pt-2 border-t border-emerald-500/20 flex items-center justify-between text-[10px] text-emerald-400/80">
                            <span>
                              Intent: <strong>{msg.aiMetadata.intent || 'General Query'}</strong>
                            </span>
                            <span>
                              {msg.aiMetadata.confidence !== undefined
                                ? `${Math.round(msg.aiMetadata.confidence * 100)}% confidence`
                                : ''}
                              {msg.aiMetadata.latencyMs !== undefined ? ` • ${msg.aiMetadata.latencyMs}ms` : ''}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Delivery status from the message API */}
                      {!isCustomer && (
                        <span className={`mt-0.5 flex items-center gap-1 text-[10px] ${msg.status === 'failed' ? 'text-rose-300' : 'text-slate-400'}`}>
                          {msg.status === 'pending' && <Clock className="h-3 w-3" />}
                          {msg.status === 'sent' && <Check className="h-3 w-3" />}
                          {(msg.status === 'delivered' || msg.status === 'read') && <CheckCheck className="h-3 w-3 text-emerald-400" />}
                          {msg.status === 'failed' && <X className="h-3 w-3 text-rose-400" />}
                          {msg.status === 'pending' ? 'Pending' : msg.status === 'sent' ? 'Sent' : msg.status === 'delivered' ? 'Delivered' : msg.status === 'read' ? 'Read' : msg.status === 'failed' ? 'Failed to deliver' : 'Delivery status unavailable'}
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* Live Typing Indicator */}
                {activeTyping?.isTyping && (
                  <div className="flex items-center gap-2 text-xs text-emerald-400 bg-slate-900/90 border border-emerald-500/30 px-3 py-1.5 rounded-full w-fit animate-fade-in shadow-sm">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    <span className="font-medium">{activeTyping.sender || 'Customer'} is typing...</span>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Bottom Input Area */}
              <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-950/95 space-y-2">
                {/* Canned Responses Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto text-[11px] pb-1">
                  <span className="text-slate-500 font-medium shrink-0">Quick templates:</span>
                  {[
                    'We have an opening today at 4:30 PM.',
                    'Your appointment is confirmed!',
                    'Please send a photo so our team can evaluate.',
                    'Let me check our stock and get right back to you.',
                  ].map((template) => (
                    <button
                      key={template}
                      type="button"
                      onClick={() => setInputMessage(template)}
                      className="whitespace-nowrap px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 transition-colors"
                    >
                      {template}
                    </button>
                  ))}
                </div>

                {/* Message Input Form */}
                <form onSubmit={handleSendMessage} className="flex items-center gap-2 min-w-0">
                  <input
                    ref={documentInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,application/pdf"
                    onChange={handleDocumentSelected}
                    className="hidden"
                  />
                  {activeConversation.channel === 'WHATSAPP' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      title="Send PDF or document"
                      className="h-10 w-10 shrink-0"
                      disabled={isSendingDocument}
                      onClick={() => documentInputRef.current?.click()}
                    >
                      <Paperclip className="w-4 h-4" />
                    </Button>
                  )}
                  <div className="flex-1 min-w-0">
                    <Input
                      placeholder={
                        activeConversation.status === 'HUMAN_TAKEOVER'
                          ? 'Type human agent reply (will be delivered to customer)...'
                          : 'Type to reply (sending will automatically take over this chat)...'
                      }
                      value={inputMessage}
                      onChange={handleInputChange}
                      className="h-10 w-full text-xs sm:text-sm bg-slate-900"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    className="h-10 px-4 font-semibold shrink-0"
                    disabled={isSending || !inputMessage.trim()}
                  >
                    <Send className="w-4 h-4 mr-1.5" />
                    {isSending ? 'Sending…' : 'Send'}
                  </Button>
                </form>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-slate-900/20">
              <MessageSquare className="w-12 h-12 text-slate-600 mb-3" />
              <h3 className="text-base font-semibold text-white">No Conversation Selected</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-sm">
                Select an active customer chat from the left panel to review message transcripts or perform human intervention.
              </p>
            </div>
          )}

          {/* ============================================================== */}
          {/* RIGHT PANE: Customer Context, AI Lead Log, Appointments      */}
          {/* ============================================================== */}
          {activeConversation && (
            <div className="w-64 2xl:w-72 border-l border-slate-800 bg-slate-950 p-4 overflow-y-auto space-y-4 shrink-0 hidden 2xl:block">
              {renderCustomerContextPanel()}
            </div>
          )}

          {/* Mobile / Tablet Slide-out Drawer for Context Panel */}
          {showContextSheet && activeConversation && (
            <div className="fixed inset-0 z-40 flex 2xl:hidden">
              <div
                className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
                onClick={() => setShowContextSheet(false)}
              />
              <div className="relative z-50 ml-auto h-full w-80 max-w-full bg-slate-950 border-l border-slate-800 p-4 overflow-y-auto shadow-2xl">
                <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-800">
                  <span className="font-semibold text-sm text-white flex items-center gap-2">
                    <Info className="w-4 h-4 text-emerald-400" />
                    Customer Context
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setShowContextSheet(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                {renderCustomerContextPanel()}
              </div>
            </div>
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}

export default function LiveConversationsPage() {
  return (
    <React.Suspense
      fallback={
        <div aria-busy="true" aria-label="Loading live chat console"><div className="h-[calc(100vh-6.5rem)]"><div className="h-full"><div className="flex h-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/80"><div className="w-full border-r border-slate-800 md:w-80"><Skeleton className="m-4 h-8" />{[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} className="mx-4 mb-4 h-16" />)}</div><div className="hidden flex-1 flex-col md:flex"><Skeleton className="h-16 rounded-none" /><div className="flex-1 space-y-4 p-6"><Skeleton className="h-14 w-2/3 rounded-2xl" /><Skeleton className="ml-auto h-16 w-1/2 rounded-2xl" /></div><Skeleton className="m-4 h-10" /></div></div></div></div></div>
      }
    >
      <ConversationsContent />
    </React.Suspense>
  );
}
