'use client';

import * as React from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import {
  Radio,
  Smartphone,
  Globe,
  CheckCircle2,
  Zap,
  Server,
  Activity,
} from 'lucide-react';
import { useAgencyStore } from '@/lib/store';
import { readSession } from '@/lib/session';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { Badge } from '@/ui/Badge';
import { Alert } from '@/ui/Alert';
import { CardGridSkeleton, Skeleton } from '@/ui/Skeleton';

export default function ChannelsPage() {
  const { businesses, refreshBusiness, dataLoad } = useAgencyStore();
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  const [canManageChannels, setCanManageChannels] = React.useState(demoMode);
  const [actionError, setActionError] = React.useState('');

  React.useEffect(() => {
    const role = readSession()?.user.role;
    setCanManageChannels(demoMode || role === 'SUPERADMIN' || role === 'AGENCY_ADMIN' || role === 'BUSINESS_OWNER');
  }, [demoMode]);

  const disconnect = async (businessId: string, channelId?: string) => {
    if (!channelId) return;
    setActionError('');
    try {
      await api.disconnectChannel(channelId, businessId);
      await refreshBusiness(businessId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not disconnect channel.');
    }
  };

  const whatsappInstances = businesses.map((b) => ({
    bizId: b.id,
    bizName: b.name,
    channel: b.channels.whatsapp,
  }));

  const instagramInstances = businesses.map((b) => ({
    bizId: b.id,
    bizName: b.name,
    channel: b.channels.instagram,
  }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2">
            <Radio className="w-7 h-7 text-emerald-400" />
            Omnichannel Gateway Infrastructure
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            WhatsApp Baileys in-app engine and Meta Cloud Graph API sessions across all business tenants.
          </p>
        </div>

        <div className="text-xs text-slate-500">Channel state is reported by the business API.</div>
      </div>

      {actionError && <Alert variant="destructive" title="Channel action failed">{actionError}</Alert>}
      {dataLoad.businesses.status === 'error' && <Alert variant="destructive" title="Channels unavailable">{dataLoad.businesses.error}</Alert>}

      {/* Infrastructure Telemetry Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              WhatsApp Provider
            </span>
            <Server className="w-4 h-4 text-emerald-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-white">Baileys Engine (In-App)</div>
            <p className="text-xs text-slate-400 mt-1">Direct WhatsApp connection running inside AgencyBot.</p>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Instagram Provider
            </span>
            <Activity className="w-4 h-4 text-sky-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-white">Meta Graph API</div>
            <p className="text-xs text-slate-400 mt-1">Page credentials are configured per business channel.</p>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Connected Channels
            </span>
            <Zap className="w-4 h-4 text-teal-400" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-emerald-400">
              {(dataLoad.businesses.status === 'idle' || dataLoad.businesses.status === 'loading') && businesses.length === 0 ? <Skeleton className="inline-block h-7 w-10 align-middle" /> : <>{whatsappInstances.filter((w) => w.channel.connected).length + instagramInstances.filter((i) => i.channel.connected).length} Active</>}
            </div>
            <p className="text-xs text-slate-400 mt-1">Live counts from configured business channels</p>
          </CardContent>
        </Card>
      </div>

      {/* WhatsApp Instances Grid */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-[#25D366]" />
          WhatsApp Baileys Instances (In-App)
        </h2>

        {(dataLoad.businesses.status === 'idle' || dataLoad.businesses.status === 'loading') && businesses.length === 0 ? (
          <div aria-busy="true" aria-label="Loading WhatsApp channels"><CardGridSkeleton count={4} /></div>
        ) : dataLoad.businesses.status === 'error' ? null : businesses.length === 0 ? (
          null
        ) : <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {whatsappInstances.map((inst) => (
            <Card
              key={inst.bizId}
              className="border-slate-800 bg-slate-900/60 hover:border-slate-700 transition-all"
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base text-white">{inst.bizName}</CardTitle>
                  <Badge variant={inst.channel.connected ? 'whatsapp' : inst.channel.status === 'ERROR' ? 'destructive' : inst.channel.status === 'QR_READY' ? 'warning' : 'outline'}>
                    {inst.channel.connected && <CheckCircle2 className="mr-1 h-3 w-3" />}
                    {inst.channel.status || 'NOT CONFIGURED'}
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  {inst.channel.instanceName
                    ? <>Provider instance: <code>{inst.channel.instanceName}</code></>
                    : 'Provider instance name is not available from the API.'}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Phone Number:</span>
                    <span className="font-mono text-slate-200">
                      {inst.channel.phoneNumber || 'Not Paired'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Channel ID:</span>
                    <span className="font-mono text-slate-200">{inst.channel.id || 'Not available'}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-400">
                    Webhook:{' '}
                    <code className="text-emerald-400/80">/api/webhooks/whatsapp/:instanceName</code>
                  </span>

                  {canManageChannels ? (
                    inst.channel.connected ? (
                      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => void disconnect(inst.bizId, inst.channel.id)}>
                        Disconnect
                      </Button>
                    ) : (
                      <Link href={`/businesses/${inst.bizId}?tab=channels`}>
                        <Button variant="outline" size="sm" className="h-8 text-xs">Configure</Button>
                      </Link>
                    )
                  ) : (
                    <span className="text-[11px] text-slate-500">Read only</span>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>}
      </div>

      {/* Instagram Grid */}
      <div className="space-y-4 pt-4">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Globe className="w-5 h-5 text-[#E1306C]" />
          Instagram Direct API Sessions
        </h2>

        {(dataLoad.businesses.status === 'idle' || dataLoad.businesses.status === 'loading') && businesses.length === 0 ? (
          <div aria-busy="true" aria-label="Loading Instagram channels"><CardGridSkeleton count={4} /></div>
        ) : dataLoad.businesses.status === 'error' || businesses.length === 0 ? null : <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {instagramInstances.map((inst) => (
            <Card
              key={inst.bizId}
              className="border-slate-800 bg-slate-900/60 hover:border-slate-700 transition-all"
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base text-white">{inst.bizName}</CardTitle>
                  {inst.channel.connected ? (
                    <Badge variant="instagram">
                      <CheckCircle2 className="w-3 h-3 mr-1" /> Connected
                    </Badge>
                  ) : (
                    <Badge variant="outline">Unlinked</Badge>
                  )}
                </div>
                <CardDescription className="text-xs">
                  {inst.channel.username
                    ? `Handle: ${inst.channel.username}`
                    : inst.channel.pageId
                      ? `Meta Page ID: ${inst.channel.pageId}`
                      : 'Account details are not exposed by the API.'}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Meta Page ID:</span>
                    <span className="font-mono text-slate-200">{inst.channel.pageId || 'Not exposed'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Channel ID:</span>
                    <span className="font-mono text-slate-200">{inst.channel.id || 'Not available'}</span>
                  </div>
                </div>

                <div className="flex items-center justify-end pt-1">
                  {canManageChannels ? (
                    inst.channel.connected ? (
                      <Button variant="outline" size="sm" className="h-8 text-xs border-[#E1306C]/40 text-[#E1306C] hover:bg-[#E1306C]/10" onClick={() => void disconnect(inst.bizId, inst.channel.id)}>
                        Disconnect
                      </Button>
                    ) : (
                      <Link href={`/businesses/${inst.bizId}?tab=channels`}>
                        <Button variant="outline" size="sm" className="h-8 text-xs border-[#E1306C]/40 text-[#E1306C] hover:bg-[#E1306C]/10">Configure</Button>
                      </Link>
                    )
                  ) : (
                    <span className="text-[11px] text-slate-500">Read only</span>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>}
      </div>
    </div>
  );
}
