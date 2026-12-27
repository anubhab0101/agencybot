'use client';

import * as React from 'react';
import { useAgencyStore } from '@/lib/store';
import { getAccessToken, readSession } from '@/lib/session';
import { api } from '@/lib/api';
import { mapBusiness, mapConversation, mapKnowledgeEntry, mapMessage } from '@/lib/api-mappers';

export function DashboardDataBridge({ children }: { children: React.ReactNode }) {
  const businesses = useAgencyStore((state) => state.businesses);
  const selectedBusinessId = useAgencyStore((state) => state.selectedBusinessId);
  const activeConversationId = useAgencyStore((state) => state.activeConversationId);
  const replaceBusinesses = useAgencyStore((state) => state.replaceBusinesses);
  const replaceConversations = useAgencyStore((state) => state.replaceConversations);
  const replaceMessages = useAgencyStore((state) => state.replaceMessages);
  const setMessageLoadState = useAgencyStore((state) => state.setMessageLoadState);
  const replaceKnowledgeEntries = useAgencyStore((state) => state.replaceKnowledgeEntries);
  const setSelectedBusinessId = useAgencyStore((state) => state.setSelectedBusinessId);
  const setDataLoadState = useAgencyStore((state) => state.setDataLoadState);
  const [version, setVersion] = React.useState(0);

  React.useEffect(() => {
    const onSessionChange = () => setVersion((value) => value + 1);
    window.addEventListener('agencybot:session-changed', onSessionChange);
    return () => window.removeEventListener('agencybot:session-changed', onSessionChange);
  }, []);

  React.useEffect(() => {
    if (!getAccessToken()) return;
    let cancelled = false;
    const session = readSession();
    const isAgencyAdmin = session?.user.role === 'SUPERADMIN' || session?.user.role === 'AGENCY_ADMIN';

    const loadBusinesses = async () => {
      setDataLoadState('businesses', { status: 'loading' });
      try {
        const rawBusinesses = isAgencyAdmin
          ? await api.getBusinesses()
          : [await api.getCurrentBusiness()];
        if (cancelled) return;

        const mappedBusinesses = rawBusinesses.map(mapBusiness);
        replaceBusinesses(mappedBusinesses);
        if (!isAgencyAdmin) {
          const ownBusinessId = session?.user.businessId || mappedBusinesses[0]?.id;
          if (ownBusinessId) setSelectedBusinessId(ownBusinessId);
        } else if (!useAgencyStore.getState().selectedBusinessId) {
          setSelectedBusinessId('ALL');
        }
        setDataLoadState('businesses', { status: 'ready' });
      } catch (error) {
        if (cancelled) return;
        console.error('Could not load AgencyBot businesses', error);
        setDataLoadState('businesses', {
          status: 'error',
          error: error instanceof Error ? error.message : 'Could not load businesses.',
        });
      }
    };

    void loadBusinesses();
    return () => {
      cancelled = true;
    };
  }, [version, replaceBusinesses, setSelectedBusinessId, setDataLoadState]);

  const businessIds = businesses.map((business) => business.id);
  const businessIdsKey = businessIds.join('|');

  React.useEffect(() => {
    if (!getAccessToken() || !businessIds.length) return;
    const targetIds = selectedBusinessId === 'ALL'
      ? businessIds
      : businessIds.includes(selectedBusinessId)
        ? [selectedBusinessId]
        : [];
    if (!targetIds.length) return;

    let cancelled = false;
    const loadTenantData = async () => {
      setDataLoadState('conversations', { status: 'loading' });
      setDataLoadState('knowledge', { status: 'loading' });
      try {
        const tenantRows = await Promise.all(targetIds.map(async (businessId) => {
          const [rawConversations, rawKnowledge] = await Promise.all([
            api.getConversations(businessId),
            api.getKnowledgeEntries(businessId),
          ]);
          return { rawConversations, rawKnowledge };
        }));
        if (cancelled) return;

        replaceConversations(tenantRows.flatMap(({ rawConversations }) => rawConversations.map(mapConversation)));
        replaceKnowledgeEntries(tenantRows.flatMap(({ rawKnowledge }) => rawKnowledge.map(mapKnowledgeEntry)));
        setDataLoadState('conversations', { status: 'ready' });
        setDataLoadState('knowledge', { status: 'ready' });
      } catch (error) {
        if (cancelled) return;
        console.error('Could not load selected-business data', error);
        const message = error instanceof Error ? error.message : 'Could not load business data.';
        setDataLoadState('conversations', { status: 'error', error: message });
        setDataLoadState('knowledge', { status: 'error', error: message });
      }
    };

    void loadTenantData();
    return () => {
      cancelled = true;
    };
  }, [businessIdsKey, selectedBusinessId, replaceConversations, replaceKnowledgeEntries, setDataLoadState]);

  React.useEffect(() => {
    if (!activeConversationId || !selectedBusinessId || !getAccessToken()) return;
    const conversation = useAgencyStore.getState().conversations.find((item) => item.id === activeConversationId);
    if (!conversation) return;

    let cancelled = false;
    setMessageLoadState(activeConversationId, { status: 'loading' });
    api.getMessages(activeConversationId, conversation.businessId)
      .then((rawMessages) => {
        if (!cancelled) {
          replaceMessages(activeConversationId, rawMessages.map((message) => mapMessage(message, activeConversationId)));
          setMessageLoadState(activeConversationId, { status: 'ready' });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.error('Could not load conversation messages', error);
          setMessageLoadState(activeConversationId, { status: 'error', error: error instanceof Error ? error.message : 'Could not load messages.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeConversationId, selectedBusinessId, replaceMessages, setMessageLoadState]);

  return <>{children}</>;
}
