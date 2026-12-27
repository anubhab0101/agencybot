'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Building2,
  ChevronRight,
  Clock,
  MessageSquare,
  PlusCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAgencyStore } from '@/lib/store';
import { readSession } from '@/lib/session';
import { formatRelativeTime } from '@/lib/utils';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { Textarea } from '@/ui/Textarea';
import { Alert } from '@/ui/Alert';

interface BusinessStats {
  businessId: string;
  totalConversations: number;
  openConversations: number;
  humanTakeoverConversations: number;
  totalContacts: number;
  activeChannels: number;
  messagesToday: number;
}

export default function DashboardOverviewPage() {
  const { businesses, conversations, selectedBusinessId, addBusiness, dataLoad } = useAgencyStore();
  const [onboardModalOpen, setOnboardModalOpen] = React.useState(false);
  const [newBizName, setNewBizName] = React.useState('');
  const [newBizIndustry, setNewBizIndustry] = React.useState('Healthcare / Dental');
  const [newBizPhone, setNewBizPhone] = React.useState('');
  const [newBizTone, setNewBizTone] = React.useState<'FORMAL' | 'FRIENDLY' | 'CASUAL' | 'EMPATHETIC'>('FRIENDLY');
  const [newBizInstructions, setNewBizInstructions] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState('');
  const [statsById, setStatsById] = React.useState<Record<string, BusinessStats>>({});
  const [statsLoading, setStatsLoading] = React.useState(false);
  const [statsError, setStatsError] = React.useState('');
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  const [canManageBusinesses, setCanManageBusinesses] = React.useState(demoMode);

  React.useEffect(() => {
    const role = readSession()?.user.role;
    setCanManageBusinesses(demoMode || role === 'SUPERADMIN' || role === 'AGENCY_ADMIN');
  }, [demoMode]);

  const filteredBusinesses = selectedBusinessId === 'ALL'
    ? businesses
    : businesses.filter((business) => business.id === selectedBusinessId);
  const filteredConversations = selectedBusinessId === 'ALL'
    ? conversations
    : conversations.filter((conversation) => conversation.businessId === selectedBusinessId);
  const selectedIdsKey = filteredBusinesses.map((business) => business.id).join('|');

  React.useEffect(() => {
    let cancelled = false;
    const targets = filteredBusinesses;

    if (!targets.length) {
      setStatsById({});
      setStatsLoading(false);
      setStatsError('');
      return;
    }

    setStatsLoading(true);
    setStatsError('');
    void Promise.allSettled(targets.map((business) => api.getBusinessStats(business.id)))
      .then((results) => {
        if (cancelled) return;
        const next: Record<string, BusinessStats> = {};
        let failures = 0;
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') next[targets[index].id] = result.value;
          else failures += 1;
        });
        setStatsById(next);
        setStatsError(failures ? 'Some business statistics could not be loaded.' : '');
      })
      .finally(() => {
        if (!cancelled) setStatsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedIdsKey]);

  const allStatsLoaded = filteredBusinesses.length > 0 && filteredBusinesses.every((business) => statsById[business.id]);
  const activeBusinessCount = filteredBusinesses.filter((business) => business.status === 'ACTIVE').length;
  const totalOpenConversations = allStatsLoaded
    ? filteredBusinesses.reduce((total, business) => total + statsById[business.id].openConversations, 0)
    : null;
  const totalMessagesToday = allStatsLoaded
    ? filteredBusinesses.reduce((total, business) => total + statsById[business.id].messagesToday, 0)
    : null;
  const pendingTakeovers = allStatsLoaded
    ? filteredBusinesses.reduce((total, business) => total + statsById[business.id].humanTakeoverConversations, 0)
    : null;

  const handleCreateBusiness = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newBizName.trim() || isCreating) return;
    setCreateError('');
    setIsCreating(true);

    try {
      await addBusiness({
        name: newBizName.trim(),
        industry: newBizIndustry,
        ...(newBizPhone.trim() ? { phone: newBizPhone.trim() } : {}),
        aiPersona: {
          tone: newBizTone,
          defaultLanguage: 'English',
          supportedLanguages: ['English'],
          customInstructions: newBizInstructions.trim(),
        },
      });
      setOnboardModalOpen(false);
      setNewBizName('');
      setNewBizPhone('');
      setNewBizInstructions('');
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Could not create this business. Try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const metricsAvailable = !statsLoading && allStatsLoaded;
  const businessCountAvailable = dataLoad.businesses.status === 'ready';

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800/80 pb-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Agency Control Center
            <Badge variant="emerald" className="hidden text-xs sm:inline-flex">
              <Sparkles className="mr-1 h-3 w-3" /> Multi-Tenant AI
            </Badge>
          </h1>
          <p className="mt-1 text-sm text-slate-400">Live business and conversation data from your AgencyBot workspace.</p>
        </div>

        <div className="flex items-center gap-2.5">
          {pendingTakeovers !== null && pendingTakeovers > 0 && (
            <Link href="/conversations?status=HUMAN_TAKEOVER">
              <Button variant="destructive" size="sm">
                <AlertTriangle className="mr-1.5 h-4 w-4" /> Takeover Queue ({pendingTakeovers})
              </Button>
            </Link>
          )}
          {canManageBusinesses && (
            <Button onClick={() => { setCreateError(''); setOnboardModalOpen(true); }} variant="primary" size="sm">
              <PlusCircle className="mr-1.5 h-4 w-4" /> Onboard New Business
            </Button>
          )}
        </div>
      </div>

      {statsError && <Alert variant="warning" title="Statistics partially unavailable">{statsError}</Alert>}
      {dataLoad.businesses.status === 'error' && <Alert variant="destructive" title="Businesses unavailable">{dataLoad.businesses.error}</Alert>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Active Businesses</span>
            <Building2 className="h-4 w-4 text-emerald-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {businessCountAvailable ? activeBusinessCount : '—'}
              <span className="ml-1.5 text-sm font-normal text-slate-400">/ {businessCountAvailable ? filteredBusinesses.length : '—'} total</span>
            </div>
            <div className="mt-2 text-xs text-slate-400">Current business selection</div>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Messages Today</span>
            <MessageSquare className="h-4 w-4 text-sky-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {metricsAvailable && totalMessagesToday !== null ? totalMessagesToday.toLocaleString() : '—'}
            </div>
            <div className="mt-2 flex items-center gap-1 text-xs text-slate-400">
              <ArrowUpRight className="h-3.5 w-3.5" /> Reported by the business API
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Open Conversations</span>
            <Bot className="h-4 w-4 text-teal-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {metricsAvailable && totalOpenConversations !== null ? totalOpenConversations.toLocaleString() : '—'}
            </div>
            <div className="mt-2 text-xs text-slate-400">Current conversations reported by the API</div>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Human Takeovers</span>
            <AlertTriangle className="h-4 w-4 text-rose-400" />
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold tracking-tight sm:text-3xl ${pendingTakeovers ? 'text-rose-400' : 'text-white'}`}>
              {metricsAvailable && pendingTakeovers !== null ? pendingTakeovers.toLocaleString() : '—'}
            </div>
            <div className="mt-2 text-xs text-slate-400">Conversations currently assigned to a human</div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-slate-800 bg-slate-900/50">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">Recent Conversations</CardTitle>
            <CardDescription>Latest conversations in the selected business scope.</CardDescription>
          </div>
          <Link href="/conversations">
            <Button variant="outline" size="sm" className="text-xs">
              Open Chat Console <ChevronRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {dataLoad.conversations.status === 'loading' && filteredConversations.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">Loading conversations…</p>
          ) : dataLoad.conversations.status === 'error' ? (
            <p className="py-8 text-center text-sm text-rose-300">{dataLoad.conversations.error || 'Could not load conversations.'}</p>
          ) : filteredConversations.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">No conversations in this business scope yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/60">
              {filteredConversations.slice(0, 5).map((conversation) => (
                <div key={conversation.id} className="flex flex-col justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-slate-850/30 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3">
                    <Avatar src={conversation.customer.avatar} fallback={conversation.customer.name} channelBadge={conversation.channel} size="md" />
                    <div className="flex min-w-0 flex-col">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">{conversation.customer.name}</span>
                        {selectedBusinessId === 'ALL' && <span className="text-xs text-slate-400">• {conversation.businessName}</span>}
                        <Badge variant={conversation.status === 'HUMAN_TAKEOVER' ? 'destructive' : conversation.status === 'RESOLVED' ? 'secondary' : 'emerald'} size="sm">
                          {conversation.status === 'HUMAN_TAKEOVER' ? 'Human takeover' : conversation.status === 'RESOLVED' ? 'Resolved' : 'AI active'}
                        </Badge>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-300">
                        <span className="font-medium text-slate-500">{conversation.lastMessage.sender === 'CUSTOMER' ? 'Customer' : conversation.lastMessage.sender === 'AI' ? 'AI' : 'Agent'}:</span>{' '}
                        {conversation.lastMessage.content || 'No message content'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 text-xs text-slate-400 sm:justify-end">
                    <span className="flex items-center gap-1 text-[11px]"><Clock className="h-3 w-3" />{formatRelativeTime(conversation.lastMessage.timestamp)}</span>
                    <Link href={`/conversations?id=${encodeURIComponent(conversation.id)}`}>
                      <Button variant="secondary" size="sm" className="h-7 px-2.5 text-xs">Reply <Send className="ml-1 h-3 w-3" /></Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={onboardModalOpen} onOpenChange={setOnboardModalOpen}>
        <DialogContent onClose={() => setOnboardModalOpen(false)}>
          <form onSubmit={handleCreateBusiness}>
            <DialogHeader>
              <DialogTitle>Onboard New Business Client</DialogTitle>
              <DialogDescription>Create a business workspace with its starter AI configuration.</DialogDescription>
            </DialogHeader>

            {createError && <Alert variant="destructive" title="Could not create business">{createError}</Alert>}
            <div className="space-y-4 py-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Business Name *</label>
                <Input required maxLength={160} placeholder="e.g. Lumina Dental Specialists" value={newBizName} onChange={(event) => setNewBizName(event.target.value)} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">Industry</label>
                  <Select value={newBizIndustry} onChange={(event) => setNewBizIndustry(event.target.value)}>
                    <option value="Healthcare / Dental">Healthcare / Dental</option>
                    <option value="Wellness & Spa">Wellness & Spa</option>
                    <option value="Automotive">Automotive</option>
                    <option value="Real Estate">Real Estate</option>
                    <option value="Restaurant / Cafe">Restaurant / Cafe</option>
                    <option value="Legal & Financial">Legal & Financial</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">Business Phone</label>
                  <Input type="tel" maxLength={40} placeholder="Optional" value={newBizPhone} onChange={(event) => setNewBizPhone(event.target.value)} />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">AI Brand Persona Tone</label>
                <Select value={newBizTone} onChange={(event) => setNewBizTone(event.target.value as typeof newBizTone)}>
                  <option value="FRIENDLY">Friendly & Approachable</option>
                  <option value="FORMAL">Formal & Professional</option>
                  <option value="EMPATHETIC">Empathetic & Caring</option>
                  <option value="CASUAL">Casual & Enthusiastic</option>
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Custom AI Instructions</label>
                <Textarea placeholder="Add business specific instructions, if needed." value={newBizInstructions} onChange={(event) => setNewBizInstructions(event.target.value)} rows={3} />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOnboardModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={isCreating}>
                {isCreating ? 'Creating business…' : 'Create business'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
