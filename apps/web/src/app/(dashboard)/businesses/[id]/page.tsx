'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  Building2,
  ArrowLeft,
  Save,
  QrCode,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Clock,
  ShieldCheck,
  Calendar,
  Search,
  ShoppingCart,
  FileText,
  UserPlus,
  Radio,
  ExternalLink,
  Smartphone,
  Globe,
  Sliders,
  AlertCircle,
} from 'lucide-react';
import { useAgencyStore } from '@/lib/store';
import { api, ApiError } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { Badge } from '@/ui/Badge';
import { Input } from '@/ui/Input';
import { Textarea } from '@/ui/Textarea';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/ui/Tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/ui/Dialog';
import { Alert } from '@/ui/Alert';
import { BusinessMediaAsset, BusinessOperatingHours, BusinessTone, SampleChatExample } from '@/types';
import { readSession } from '@/lib/session';
import { BusinessDetailSkeleton } from '@/ui/Skeleton';

function BusinessDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const businessId = params.id as string;
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

  const { businesses, updateBusiness, refreshBusiness, dataLoad } = useAgencyStore();
  const business = businesses.find((b) => b.id === businessId);
  const [canEditBusiness, setCanEditBusiness] = React.useState(demoMode);

  React.useEffect(() => {
    const role = readSession()?.user.role;
    setCanEditBusiness(demoMode || role === 'SUPERADMIN' || role === 'AGENCY_ADMIN' || role === 'BUSINESS_OWNER');
  }, [demoMode]);
  const [activeTab, setActiveTab] = React.useState(searchParams.get('tab') || 'profile');
  const [saveSuccess, setSaveSuccess] = React.useState(false);
  const [saveError, setSaveError] = React.useState('');
  const [isSaving, setIsSaving] = React.useState(false);
  const [isVerifyingAi, setIsVerifyingAi] = React.useState(false);
  const [aiAuditError, setAiAuditError] = React.useState('');
  const [aiAudit, setAiAudit] = React.useState<{
    score: number;
    summary: string;
    missingCritical: string[];
    suggestions: Array<{ area: string; recommendation: string; example?: string }>;
    readyForLiveChat: boolean;
  } | null>(null);
  const [businessStats, setBusinessStats] = React.useState<{
    totalConversations: number;
    openConversations: number;
    humanTakeoverConversations: number;
    totalContacts: number;
    activeChannels: number;
    messagesToday: number;
  } | null>(null);
  const [statsError, setStatsError] = React.useState('');
  const [isStatsLoading, setIsStatsLoading] = React.useState(false);

  // Form states initialized from business
  const [name, setName] = React.useState('');
  const [industry, setIndustry] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [upiId, setUpiId] = React.useState('');
  const [gstin, setGstin] = React.useState('');
  const [timezone, setTimezone] = React.useState('America/New_York');
  const [operatingHours, setOperatingHours] = React.useState<Record<string, BusinessOperatingHours>>({});

  // Persona states
  const [tone, setTone] = React.useState<BusinessTone>('FRIENDLY');
  const [defaultLanguage, setDefaultLanguage] = React.useState('English');
  const [supportedLanguages, setSupportedLanguages] = React.useState<string[]>(['English']);
  const [customInstructions, setCustomInstructions] = React.useState('');

  // Tools state
  const [tools, setTools] = React.useState({
    appointmentBooking: true,
    productLookup: true,
    orders: false,
    quotes: true,
    leadCapture: true,
  });
  const [mediaCatalog, setMediaCatalog] = React.useState<BusinessMediaAsset[]>([]);
  const [newAssetTitle, setNewAssetTitle] = React.useState('');
  const [newAssetType, setNewAssetType] = React.useState<'PDF' | 'IMAGE'>('PDF');
  const [newAssetUrl, setNewAssetUrl] = React.useState('');
  const [salesMode, setSalesMode] = React.useState<'STANDARD' | 'SALES_CLOSER'>('STANDARD');
  const [sampleChats, setSampleChats] = React.useState<SampleChatExample[]>([]);
  const [newSampleLabel, setNewSampleLabel] = React.useState('');
  const [newSampleCustomer, setNewSampleCustomer] = React.useState('');
  const [newSampleReply, setNewSampleReply] = React.useState('');

  // Channels state
  const [isQrModalOpen, setIsQrModalOpen] = React.useState(false);
  const [qrChannelId, setQrChannelId] = React.useState<string | null>(business?.channels.whatsapp.id || null);
  const [qrCode, setQrCode] = React.useState<string | null>(null);
  const [channelActionError, setChannelActionError] = React.useState('');
  const [channelActionBusy, setChannelActionBusy] = React.useState(false);
  const [whatsappAuthMode, setWhatsappAuthMode] = React.useState<'qr' | 'code'>('qr');
  const [pairingPhone, setPairingPhone] = React.useState('');
  const [pairingCodeResult, setPairingCodeResult] = React.useState<string | null>(null);
  const [isRequestingPairingCode, setIsRequestingPairingCode] = React.useState(false);
  const [isInstagramModalOpen, setIsInstagramModalOpen] = React.useState(false);
  const [instagramPageId, setInstagramPageId] = React.useState('');
  const [instagramAccessToken, setInstagramAccessToken] = React.useState('');

  React.useEffect(() => {
    if (business) {
      setName(business.name);
      setIndustry(business.industry);
      setDescription(business.description);
      setAddress(business.address);
      setPhone(business.phone);
      setEmail(business.email);
      setUpiId(business.upiId || '');
      setGstin(business.gstin || '');
      setTimezone(business.timezone);
      setOperatingHours(business.operatingHours);

      setTone(business.aiPersona.tone);
      setDefaultLanguage(business.aiPersona.defaultLanguage);
      setSupportedLanguages(business.aiPersona.supportedLanguages);
      setCustomInstructions(business.aiPersona.customInstructions);

      setTools(business.tools);
      setMediaCatalog(business.mediaCatalog || []);
      setSalesMode(business.salesMode || 'STANDARD');
      setSampleChats(business.sampleChats || []);
    }
  }, [business]);

  React.useEffect(() => {
    if (!business) return;
    let cancelled = false;
    setBusinessStats(null);
    setStatsError('');
    setIsStatsLoading(true);
    api.getBusinessStats(business.id)
      .then((stats) => {
        if (!cancelled) setBusinessStats(stats);
      })
      .catch((error) => {
        if (!cancelled) setStatsError(error instanceof Error ? error.message : 'Business statistics are unavailable.');
      })
      .finally(() => {
        if (!cancelled) setIsStatsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [business?.id]);

  React.useEffect(() => {
    if (!isQrModalOpen || !business) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const status = await api.whatsAppStatus(business.id);
        if (cancelled) return;
        if (status.connected) {
          setQrCode(null);
          setIsQrModalOpen(false);
          await refreshBusiness(business.id);
          return;
        }
        const latestQr = await api.whatsAppQr(business.id);
        if (!cancelled && latestQr.qrCode) setQrCode(latestQr.qrCode);
      } catch (error) {
        if (!cancelled) setChannelActionError(error instanceof ApiError ? error.message : 'Could not refresh WhatsApp pairing status.');
      }
    };
    const timer = window.setInterval(() => void poll(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isQrModalOpen, business?.id, refreshBusiness]);

  if (!business) {
    if (dataLoad.businesses.status === 'idle' || dataLoad.businesses.status === 'loading') {
      return <div aria-busy="true" aria-label="Loading business details"><BusinessDetailSkeleton /></div>;
    }
    return (
      <div className="max-w-4xl mx-auto py-12 text-center space-y-4">
        <h2 className="text-xl font-bold text-white">Business Tenant Not Found</h2>
        <p className="text-sm text-slate-400">The client business ID `{businessId}` does not exist.</p>
        <Link href="/businesses">
          <Button variant="outline">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Businesses
          </Button>
        </Link>
      </div>
    );
  }

  const handleSaveAll = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError('');
    setSaveSuccess(false);
    try {
      await updateBusiness(business.id, {
        name,
        industry,
        description,
        address,
        phone,
        email,
        upiId: upiId.trim(),
        gstin: gstin.trim(),
        timezone,
        operatingHours: operatingHours as unknown as typeof business.operatingHours,
        aiPersona: {
          tone,
          defaultLanguage,
          supportedLanguages,
          customInstructions,
        },
        tools,
        mediaCatalog,
        salesMode,
        sampleChats,
      });
      setSaveSuccess(true);
      window.setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save business configuration.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleVerifyWithAi = async () => {
    if (isVerifyingAi) return;
    setIsVerifyingAi(true);
    setAiAuditError('');
    try {
      const result = await api.verifyBusinessDetails(business.id);
      setAiAudit(result);
    } catch (error) {
      setAiAuditError(error instanceof Error ? error.message : 'Could not verify business details with AI.');
    } finally {
      setIsVerifyingAi(false);
    }
  };

  const handleHoursChange = (
    day: string,
    field: 'open' | 'close' | 'closed',
    value: string | boolean
  ) => {
    setOperatingHours((prev) => ({
      ...prev,
      [day]: {
        ...prev[day],
        [field]: value,
      },
    }));
  };

  const toggleLanguage = (lang: string) => {
    if (supportedLanguages.includes(lang)) {
      if (supportedLanguages.length > 1) {
        setSupportedLanguages(supportedLanguages.filter((l) => l !== lang));
      }
    } else {
      setSupportedLanguages([...supportedLanguages, lang]);
    }
  };

  const openWhatsAppSetup = async () => {
    if (!business) return;
    setChannelActionError('');
    setChannelActionBusy(true);
    setIsQrModalOpen(true);
    try {
      const result = await api.whatsAppConnect(business.id, `${business.name} WhatsApp`);
      setQrCode(result.qrCode || null);
      setQrChannelId(result.qrCode ? 'whatsapp' : null);
      await refreshBusiness(business.id);
    } catch (error) {
      setChannelActionError(error instanceof ApiError ? error.message : 'Could not start WhatsApp pairing. Try again.');
    } finally {
      setChannelActionBusy(false);
    }
  };

  const handleRequestPairingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || !pairingPhone.trim()) return;
    setChannelActionError('');
    setIsRequestingPairingCode(true);
    setPairingCodeResult(null);
    try {
      const res = await api.whatsAppPairingCode(pairingPhone.trim(), business.id);
      setPairingCodeResult(res.pairingCode);
    } catch (error) {
      setChannelActionError(
        error instanceof ApiError ? error.message : 'Could not request pairing code. Make sure phone number includes country code.',
      );
    } finally {
      setIsRequestingPairingCode(false);
    }
  };

  const disconnectChannel = async (channelId?: string) => {
    if (!business) return;
    setChannelActionError('');
    try {
      await api.whatsAppDisconnect(business.id);
      await refreshBusiness(business.id);
    } catch (error) {
      setChannelActionError(error instanceof ApiError ? error.message : 'Could not disconnect WhatsApp.');
    }
  };

  const connectInstagram = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!business) return;
    setChannelActionError('');
    setChannelActionBusy(true);
    try {
      await api.connectChannel(
        { type: 'INSTAGRAM', name: `${business.name} Instagram`, credentials: { pageId: instagramPageId, accessToken: instagramAccessToken } },
        business.id,
      );
      setIsInstagramModalOpen(false);
      setInstagramPageId('');
      setInstagramAccessToken('');
      await refreshBusiness(business.id);
    } catch (error) {
      setChannelActionError(error instanceof ApiError ? error.message : 'Could not connect Instagram.');
    } finally {
      setChannelActionBusy(false);
    }
  };

  const daysOfWeek = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <Link href="/businesses">
            <Button variant="ghost" size="icon" className="text-slate-400 hover:text-white">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-white">{business.name}</h1>
              {business.status === 'ACTIVE' ? (
                <Badge variant="emerald" size="sm">
                  Active
                </Badge>
              ) : (
                <Badge variant="warning" size="sm">
                  Paused
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Tenant ID: <code className="text-emerald-400">{business.id}</code> • {business.industry}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {saveSuccess && (
            <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium animate-fade-in">
              <CheckCircle2 className="w-4 h-4" /> Changes Saved
            </span>
          )}
          {canEditBusiness && (
            <>
              <Button
                onClick={() => void handleVerifyWithAi()}
                variant="outline"
                disabled={isVerifyingAi}
              >
                <Sparkles className="w-4 h-4 mr-2 text-emerald-400" />
                {isVerifyingAi ? 'Verifying…' : 'Verify with AI'}
              </Button>
              <Button onClick={() => void handleSaveAll()} variant="primary" disabled={isSaving} className="shadow-lg shadow-emerald-950/40">
                <Save className="w-4 h-4 mr-2" /> {isSaving ? 'Saving…' : 'Save Configuration'}
              </Button>
            </>
          )}
        </div>
      </div>

      {saveError && <Alert variant="destructive" title="Save failed">{saveError}</Alert>}
      {aiAuditError && <Alert variant="destructive" title="AI verification failed">{aiAuditError}</Alert>}
      {aiAudit && (
        <Card className="border-emerald-500/30 bg-emerald-950/20">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <CardTitle className="text-base flex items-center gap-2 text-white">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                AI Readiness Audit
                <Badge variant={aiAudit.readyForLiveChat ? 'emerald' : 'warning'} size="sm">
                  {aiAudit.score}/100 {aiAudit.readyForLiveChat ? 'Ready' : 'Needs Details'}
                </Badge>
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={() => setAiAudit(null)}>
                Dismiss
              </Button>
            </div>
            <CardDescription className="text-slate-300">{aiAudit.summary}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {aiAudit.missingCritical.length > 0 && (
              <div>
                <p className="font-semibold text-amber-300 mb-1">Missing critical details:</p>
                <ul className="list-disc list-inside space-y-1 text-slate-200">
                  {aiAudit.missingCritical.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {aiAudit.suggestions.length > 0 && (
              <div>
                <p className="font-semibold text-emerald-300 mb-1">Suggested improvements for better AI replies:</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {aiAudit.suggestions.map((s, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1">
                      <span className="font-semibold text-white">{s.area}</span>
                      <p className="text-slate-300">{s.recommendation}</p>
                      {s.example && (
                        <p className="text-[11px] text-emerald-300/90 italic">Example: {s.example}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
      {channelActionError && <Alert variant="destructive" title="Channel action failed">{channelActionError}</Alert>}
      {statsError && <Alert variant="warning" title="Business statistics unavailable">{statsError}</Alert>}
      {!canEditBusiness && <Alert variant="info" title="Read-only business access">Your role can view this business but cannot change its settings or messaging channels.</Alert>}

      {/* Tabs Layout */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 max-w-2xl">
          <TabsTrigger value="profile">Business Profile</TabsTrigger>
          <TabsTrigger value="persona">AI Persona & Tone</TabsTrigger>
          <TabsTrigger value="tools">Autonomous Tools</TabsTrigger>
          <TabsTrigger value="channels">Live Channels</TabsTrigger>
        </TabsList>

        <fieldset disabled={!canEditBusiness} className="m-0 min-w-0 border-0 p-0">
        {/* TAB 1: Profile & Operating Hours */}
        <TabsContent value="profile" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* General Info */}
            <Card className="md:col-span-2 border-slate-800 bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-emerald-400" />
                  General Business Identity
                </CardTitle>
                <CardDescription>
                  Core contact points used by the AI to route customer inquiries and appointments.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Business Legal/Brand Name
                    </label>
                    <Input value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Industry Category
                    </label>
                    <Select value={industry} onChange={(e) => setIndustry(e.target.value)}>
                      <option value="Healthcare / Dental">Healthcare / Dental</option>
                      <option value="Wellness & Spa">Wellness & Spa</option>
                      <option value="Automotive">Automotive</option>
                      <option value="Real Estate">Real Estate</option>
                      <option value="Restaurant / Cafe">Restaurant / Cafe</option>
                      <option value="Legal & Financial">Legal & Financial</option>
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Public Business Description & Value Proposition
                  </label>
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Customer Service Phone
                    </label>
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Support Email
                    </label>
                    <Input value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Physical Facility Address
                    </label>
                    <Input value={address} onChange={(e) => setAddress(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Operating Timezone
                    </label>
                    <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                      <option value="America/New_York">Eastern Time (US / NY)</option>
                      <option value="America/Chicago">Central Time (US / Chicago)</option>
                      <option value="America/Denver">Mountain Time (US / Denver)</option>
                      <option value="America/Los_Angeles">Pacific Time (US / LA)</option>
                      <option value="Europe/London">London (GMT/BST)</option>
                      <option value="Asia/Dubai">Gulf Standard Time (Dubai)</option>
                      <option value="Asia/Kolkata">India Standard Time (IST)</option>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      UPI ID (for dynamic QR payments)
                    </label>
                    <Input
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="yourname@upi (leave blank to disable QR)"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      GSTIN (optional, shown on quotation PDFs)
                    </label>
                    <Input
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value)}
                      placeholder="22AAAAA0000A1Z5"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Quick Status Sidebar */}
            <Card className="border-slate-800 bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base">Tenant SLA Status</CardTitle>
                <CardDescription>Live operational health</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Tenant Status</span>
                    <Badge variant={business.status === 'ACTIVE' ? 'emerald' : 'warning'}>
                      {business.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Open Conversations</span>
                    <span className="font-semibold text-white">
                      {businessStats ? businessStats.openConversations.toLocaleString() : isStatsLoading ? 'Loading…' : 'Unavailable'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">AI Resolution Rate</span>
                    <span className="font-semibold text-emerald-400">
                      {business.metrics.aiResolutionRate === null ? 'Unavailable' : `${business.metrics.aiResolutionRate}%`}
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <span className="font-medium text-slate-300 block mb-2">Omnichannel Routing</span>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between p-2 rounded bg-slate-800/60">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <Smartphone className="w-3.5 h-3.5 text-[#25D366]" /> WhatsApp
                      </span>
                      {business.channels.whatsapp.connected ? (
                        <span className="text-emerald-400 font-medium">Online</span>
                      ) : (
                        <span className="text-slate-500">Offline</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between p-2 rounded bg-slate-800/60">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <Globe className="w-3.5 h-3.5 text-[#E1306C]" /> Instagram
                      </span>
                      {business.channels.instagram.connected ? (
                        <span className="text-emerald-400 font-medium">Online</span>
                      ) : (
                        <span className="text-slate-500">Offline</span>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Operating Hours Editor */}
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                Operating Hours Schedule
              </CardTitle>
              <CardDescription>
                AI uses these business hours to determine whether the clinic/store is open, answers after-hours queries, and books appointments strictly within open windows.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                {daysOfWeek.map((day) => {
                  const schedule = operatingHours[day] || {
                    open: '09:00',
                    close: '18:00',
                    closed: false,
                  };
                  return (
                    <div
                      key={day}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="w-28 capitalize font-semibold text-slate-200">{day}</div>

                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={schedule.closed}
                            onChange={(e) => handleHoursChange(day, 'closed', e.target.checked)}
                            className="rounded border-slate-700 bg-slate-900 text-emerald-600 focus:ring-emerald-500"
                          />
                          Closed
                        </label>

                        {!schedule.closed ? (
                          <div className="flex items-center gap-2">
                            <Input
                              type="time"
                              className="w-28 h-8 text-xs"
                              value={schedule.open}
                              onChange={(e) => handleHoursChange(day, 'open', e.target.value)}
                            />
                            <span className="text-slate-400">to</span>
                            <Input
                              type="time"
                              className="w-28 h-8 text-xs"
                              value={schedule.close}
                              onChange={(e) => handleHoursChange(day, 'close', e.target.value)}
                            />
                          </div>
                        ) : (
                          <span className="text-xs text-rose-400/80 italic font-medium px-4">
                            Closed All Day
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: AI Persona & Tone */}
        <TabsContent value="persona" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="border-slate-800 bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  Tone & Linguistic Profile
                </CardTitle>
                <CardDescription>
                  Configure how the AI agent talks, resolves objections, and greets prospective clients.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Conversational Tone
                  </label>
                  <Select
                    value={tone}
                    onChange={(e) =>
                      setTone(e.target.value as BusinessTone)
                    }
                  >
                    <option value="HUMAN">Human Response (Natural, detailed &amp; casual/bhai-lang friendly)</option>
                    <option value="FRIENDLY">Friendly &amp; Welcoming (Best for Spas, Salons, Hospitality)</option>
                    <option value="EMPATHETIC">Empathetic &amp; Supportive (Best for Healthcare, Dental, Counseling)</option>
                    <option value="FORMAL">Formal &amp; Executive (Best for Real Estate, Legal, Finance)</option>
                    <option value="CASUAL">Casual &amp; Modern (Best for Auto Tuning, Fitness, Streetwear)</option>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Default Language
                    </label>
                    <Select
                      value={defaultLanguage}
                      onChange={(e) => setDefaultLanguage(e.target.value)}
                    >
                      <option value="English">English</option>
                      <option value="Hindi">Hindi (हिन्दी)</option>
                      <option value="Hinglish">Hinglish</option>
                      <option value="Odia">Odia (ଓଡ଼ିଆ)</option>
                      <option value="Odlish">Odlish (Odia in English letters)</option>
                      <option value="Bengali">Bengali (বাংলা)</option>
                      <option value="Telugu">Telugu (తెలుగు)</option>
                      <option value="Marathi">Marathi (मराठी)</option>
                      <option value="Tamil">Tamil (தமிழ்)</option>
                      <option value="Gujarati">Gujarati (ગુજરાતી)</option>
                      <option value="Kannada">Kannada (ಕನ್ನಡ)</option>
                      <option value="Malayalam">Malayalam (മലയാളം)</option>
                      <option value="Punjabi">Punjabi (ਪੰਜਾਬੀ)</option>
                      <option value="Assamese">Assamese (অসমীয়া)</option>
                      <option value="Urdu">Urdu (اردو)</option>
                      <option value="Maithili">Maithili (मैथिली)</option>
                      <option value="Santali">Santali (ᱥᱟᱱᱛᱟᱲᱤ)</option>
                      <option value="Kashmiri">Kashmiri (कॉशुर)</option>
                      <option value="Nepali">Nepali (नेपाली)</option>
                      <option value="Konkani">Konkani (कोंकणी)</option>
                      <option value="Sindhi">Sindhi (سنڌي)</option>
                      <option value="Dogri">Dogri (डोगरी)</option>
                      <option value="Manipuri">Manipuri / Meitei (মৈতৈলোন্)</option>
                      <option value="Bodo">Bodo (बड़ो)</option>
                      <option value="Sanskrit">Sanskrit (संस्कृतम्)</option>
                      <option value="Spanish">Spanish</option>
                      <option value="French">French</option>
                      <option value="German">German</option>
                      <option value="Portuguese">Portuguese</option>
                      <option value="Arabic">Arabic</option>
                    </Select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Active Languages
                    </label>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {[
                        'English',
                        'Hindi',
                        'Hinglish',
                        'Odia',
                        'Odlish',
                        'Bengali',
                        'Telugu',
                        'Marathi',
                        'Tamil',
                        'Gujarati',
                        'Kannada',
                        'Malayalam',
                        'Punjabi',
                        'Assamese',
                        'Urdu',
                        'Maithili',
                        'Santali',
                        'Kashmiri',
                        'Nepali',
                        'Konkani',
                        'Sindhi',
                        'Dogri',
                        'Manipuri',
                        'Bodo',
                        'Sanskrit',
                        'Spanish',
                        'French',
                        'Portuguese',
                        'German',
                        'Arabic',
                      ].map((lang) => {
                        const isSelected = supportedLanguages.includes(lang);
                        return (
                          <button
                            key={lang}
                            type="button"
                            onClick={() => toggleLanguage(lang)}
                            className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                              isSelected
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
                            }`}
                          >
                            {lang}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Custom Prompt Instructions & Guardrails
                  </label>
                  <Textarea
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                    rows={5}
                    placeholder="Provide specific guidelines: e.g. 'Never offer more than a 15% discount. Always ask for customer email when quoting over $500.'"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    These instructions are saved to the business AI system prompt used by the NVIDIA Nemotron agent.
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Live System Prompt Preview */}
            <Card className="border-slate-800 bg-slate-900/60 flex flex-col justify-between">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Live System Prompt Compilation
                </CardTitle>
                <CardDescription>
                  Real-time generated system instructions provided to the LLM agent
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg bg-slate-950 p-3.5 border border-slate-800 font-mono text-[11px] text-emerald-300/90 leading-relaxed overflow-x-auto max-h-[380px] overflow-y-auto whitespace-pre-wrap">
{`[SYSTEM_INSTRUCTION]
You are the official AI customer concierge for "${name}".
Industry: ${industry}
Operating Hours: Mon-Fri: ${operatingHours.monday?.open || '09:00'} to ${operatingHours.monday?.close || '18:00'}.
Tone of Voice: ${tone}. Speak empathetically and concisely.
Default Language: ${defaultLanguage}. Supported: ${supportedLanguages.join(', ')}.

ENABLED AUTONOMOUS TOOLS:
${tools.appointmentBooking ? '✓ appointment_booking (Can check slots and confirm bookings)' : '✗ appointment_booking (Disabled)'}
${tools.productLookup ? '✓ product_catalog_search (Can search inventory prices)' : '✗ product_catalog_search (Disabled)'}
${tools.orders ? '✓ order_management (Can place and track orders)' : '✗ order_management (Disabled)'}
${tools.quotes ? '✓ instant_quote_calculator (Can estimate costs)' : '✗ instant_quote_calculator (Disabled)'}
${tools.leadCapture ? '✓ lead_capture (Stores name, phone, intent)' : '✗ lead_capture (Disabled)'}

BUSINESS GUARDRAILS & POLICIES:
${customInstructions || 'Follow polite business etiquette at all times.'}

ESCALATION PROTOCOL:
If user exhibits extreme frustration, requests medical or legal guarantees, or mentions an emergency, immediately trigger function "triggerHumanTakeover".`}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* IndiaMART / Sales Closer Playbook & Winning Reference Chats */}
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    Sales Mode &amp; Winning Reference Chats
                  </CardTitle>
                  <CardDescription>
                    Add up to 15 real customer → winning reply examples so the AI learns how you convince buyers and close deals (save with Save Configuration).
                  </CardDescription>
                </div>
                <Select
                  className="h-9 text-xs w-56"
                  value={salesMode}
                  onChange={(e) => setSalesMode(e.target.value as 'STANDARD' | 'SALES_CLOSER')}
                >
                  <option value="STANDARD">Standard Support Mode</option>
                  <option value="SALES_CLOSER">Sales Closer (IndiaMART Mode)</option>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                <Input
                  placeholder="Label (optional, e.g. Rate objection / Bulk MOQ)"
                  value={newSampleLabel}
                  onChange={(e) => setNewSampleLabel(e.target.value)}
                />
                <Textarea
                  rows={2}
                  placeholder="Customer message (e.g. bhai rate zyada lag raha hai, MOQ kya hai?)"
                  value={newSampleCustomer}
                  onChange={(e) => setNewSampleCustomer(e.target.value)}
                />
                <Textarea
                  rows={2}
                  placeholder="Your winning reply (how you convinced them to buy)"
                  value={newSampleReply}
                  onChange={(e) => setNewSampleReply(e.target.value)}
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="emerald"
                    size="sm"
                    disabled={sampleChats.length >= 15 || !newSampleCustomer.trim() || !newSampleReply.trim()}
                    onClick={() => {
                      setSampleChats((prev) => [
                        ...prev,
                        {
                          id: `sample-${Date.now()}`,
                          label: newSampleLabel.trim() || undefined,
                          customerMessage: newSampleCustomer.trim(),
                          staffReply: newSampleReply.trim(),
                        },
                      ]);
                      setNewSampleLabel('');
                      setNewSampleCustomer('');
                      setNewSampleReply('');
                    }}
                  >
                    Add Reference Chat ({sampleChats.length}/15)
                  </Button>
                </div>
              </div>

              {sampleChats.length > 0 && (
                <div className="space-y-2">
                  {sampleChats.map((chat) => (
                    <div
                      key={chat.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-300">
                          {chat.label || 'Reference Chat'}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[11px] text-rose-400 hover:text-rose-300"
                          onClick={() =>
                            setSampleChats((prev) => prev.filter((item) => item.id !== chat.id))
                          }
                        >
                          Remove
                        </Button>
                      </div>
                      <p className="text-slate-300"><strong className="text-slate-400">Customer:</strong> {chat.customerMessage}</p>
                      <p className="text-emerald-100"><strong className="text-emerald-400">Reply:</strong> {chat.staffReply}</p>
                    </div>
                  ))}
                </div>
              )}

              {(business.wonChats?.length || 0) > 0 && (
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <p className="text-xs font-semibold text-slate-200">
                    Auto-Captured Won Sales Chats ({business.wonChats?.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {business.wonChats?.slice(0, 6).map((won) => (
                      <div
                        key={won.id}
                        className="rounded-lg border border-emerald-500/20 bg-emerald-950/20 p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <Badge variant="emerald" size="sm">{won.trigger}</Badge>
                          <span className="text-[10px] text-slate-400">
                            {new Date(won.capturedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 whitespace-pre-wrap line-clamp-4">
                          {won.snippet}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: Business Tools Toggle */}
        <TabsContent value="tools" className="space-y-6">
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-400" />
                Autonomous Agent Tool Capabilities
              </CardTitle>
              <CardDescription>
                Enable or disable automated actions the AI can independently execute during chats.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Tool 1: Appointment Booking */}
              <div className="flex items-center justify-between p-4 rounded-xl border border-slate-800 bg-slate-950/60">
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400 border border-emerald-500/20 shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      Appointment & Consultation Booking
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Allows AI to query calendar slots, propose available times, and book visits directly into Google Calendar / Cal.com.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={tools.appointmentBooking}
                  onCheckedChange={(checked) =>
                    setTools({ ...tools, appointmentBooking: checked })
                  }
                />
              </div>

              {/* Tool 2: Product & Service Lookup */}
              <div className="flex items-center justify-between p-4 rounded-xl border border-slate-800 bg-slate-950/60">
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-sky-500/10 flex items-center justify-center text-sky-400 border border-sky-500/20 shrink-0">
                    <Search className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      Product Catalog & Service Lookup
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Enables semantic vector retrieval over business price lists, service durations, and menu items.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={tools.productLookup}
                  onCheckedChange={(checked) =>
                    setTools({ ...tools, productLookup: checked })
                  }
                />
              </div>

              {/* Tool 3: Orders */}
              <div className="flex items-center justify-between p-4 rounded-xl border border-slate-800 bg-slate-950/60">
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-teal-500/10 flex items-center justify-center text-teal-400 border border-teal-500/20 shrink-0">
                    <ShoppingCart className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      Order Processing & Tracking
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Accepts orders in chat, generates payment payment links (Stripe/WhatsApp Pay), and checks fulfillment status.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={tools.orders}
                  onCheckedChange={(checked) =>
                    setTools({ ...tools, orders: checked })
                  }
                />
              </div>

              {/* Tool 4: Quotes */}
              <div className="flex items-center justify-between p-4 rounded-xl border border-slate-800 bg-slate-950/60">
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-400 border border-amber-500/20 shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      Instant Quotations & Price Estimations
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Calculates dynamic estimates based on user specifications (e.g. square footage, car model year, dental tooth count).
                    </p>
                  </div>
                </div>
                <Switch
                  checked={tools.quotes}
                  onCheckedChange={(checked) =>
                    setTools({ ...tools, quotes: checked })
                  }
                />
              </div>

              {/* Tool 5: Lead Capture */}
              <div className="flex items-center justify-between p-4 rounded-xl border border-slate-800 bg-slate-950/60">
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-400 border border-indigo-500/20 shrink-0">
                    <UserPlus className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      Lead Capture & CRM Sync
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Extracts verified name, phone, budget, and urgency, syncing new high-value prospects into your CRM.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={tools.leadCapture}
                  onCheckedChange={(checked) =>
                    setTools({ ...tools, leadCapture: checked })
                  }
                />
              </div>
            </CardContent>
          </Card>

          {/* Reusable PDF & Image Catalog for AI Auto-Send */}
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-400" />
                AI PDFs &amp; Images Catalog
              </CardTitle>
              <CardDescription>
                Add public HTTPS links for brochures, price lists, PDFs, or product photos. The AI automatically sends them on WhatsApp when customers ask (click Save Configuration to persist).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <Input
                  className="sm:col-span-4"
                  placeholder="Title (e.g. Price List PDF)"
                  value={newAssetTitle}
                  onChange={(e) => setNewAssetTitle(e.target.value)}
                />
                <Select
                  className="sm:col-span-2"
                  value={newAssetType}
                  onChange={(e) => setNewAssetType(e.target.value as 'PDF' | 'IMAGE')}
                >
                  <option value="PDF">PDF</option>
                  <option value="IMAGE">Image</option>
                </Select>
                <Input
                  className="sm:col-span-4"
                  placeholder="https://... direct PDF or image URL"
                  value={newAssetUrl}
                  onChange={(e) => setNewAssetUrl(e.target.value)}
                />
                <Button
                  type="button"
                  variant="emerald"
                  className="sm:col-span-2"
                  onClick={() => {
                    const title = newAssetTitle.trim();
                    const url = newAssetUrl.trim();
                    if (!title || !/^https:\/\//i.test(url)) return;
                    setMediaCatalog((prev) => [
                      ...prev,
                      { id: `asset-${Date.now()}`, title, type: newAssetType, url },
                    ]);
                    setNewAssetTitle('');
                    setNewAssetUrl('');
                  }}
                >
                  Add
                </Button>
              </div>

              {mediaCatalog.length === 0 ? (
                <p className="text-slate-400">No PDFs or images added yet.</p>
              ) : (
                <div className="space-y-2">
                  {mediaCatalog.map((asset) => (
                    <div
                      key={asset.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge variant={asset.type === 'PDF' ? 'blue' : 'emerald'} size="sm">
                            {asset.type}
                          </Badge>
                          <span className="font-semibold text-white truncate">{asset.title}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">{asset.url}</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-rose-400 hover:text-rose-300 shrink-0"
                        onClick={() =>
                          setMediaCatalog((prev) => prev.filter((item) => item.id !== asset.id))
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: Channels (Evolution API QR Code & Instagram) */}
        <TabsContent value="channels" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* WhatsApp Evolution API Box */}
            <Card className="border-slate-800 bg-slate-900/60">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-[#25D366]" />
                    WhatsApp Business Channel
                  </CardTitle>
                  {business.channels.whatsapp.connected ? (
                    <Badge variant="whatsapp">Connected</Badge>
                  ) : (
                    <Badge variant="outline">Disconnected</Badge>
                  )}
                </div>
                <CardDescription>
                  Direct WhatsApp connection via in-app Baileys engine (no external server required).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {business.channels.whatsapp.connected ? (
                  <div className="space-y-3">
                    <Alert variant="success" title="WhatsApp channel connected">
                      {business.channels.whatsapp.phoneNumber ? <>Phone number {business.channels.whatsapp.phoneNumber}. </> : null}
                      Ready to send and receive autonomous AI customer messages.
                    </Alert>

                    <div className="flex items-center justify-between pt-2">
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => void disconnectChannel(business.channels.whatsapp.id)}
                      >
                        Disconnect WhatsApp
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void openWhatsAppSetup()}
                      >
                        <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Reconnect / QR
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-slate-300">
                      Link WhatsApp on your business phone (via QR scan or pairing code) to activate autonomous AI customer support.
                    </p>

                    <Button
                      onClick={() => void openWhatsAppSetup()}
                      variant="primary"
                      className="w-full bg-[#25D366] hover:bg-[#20ba59] text-slate-950 font-bold"
                    >
                      <QrCode className="w-4 h-4 mr-2" />
                      Connect WhatsApp (QR / Code)
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Instagram Channel Box */}
            <Card className="border-slate-800 bg-slate-900/60">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Globe className="w-5 h-5 text-[#E1306C]" />
                    Instagram Direct Channel
                  </CardTitle>
                  {business.channels.instagram.connected ? (
                    <Badge variant="instagram">Connected</Badge>
                  ) : (
                    <Badge variant="outline">Disconnected</Badge>
                  )}
                </div>
                <CardDescription>
                  Meta Graph API for direct messaging, story mentions, and comment-to-DM funnels.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {business.channels.instagram.connected ? (
                  <div className="space-y-3">
                    <Alert variant="info" title="Instagram channel connected">
                      {business.channels.instagram.username
                        ? <>Connected account: <span className="font-semibold text-white">{business.channels.instagram.username}</span>.</>
                        : business.channels.instagram.pageId
                          ? <>Connected Meta Page ID: <span className="font-mono text-white">{business.channels.instagram.pageId}</span>.</>
                          : 'The API has not exposed Instagram account details for this channel.'}
                    </Alert>

                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => void disconnectChannel(business.channels.instagram.id)}
                    >
                      Disconnect Instagram Page
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-slate-300">
                      Connect the client&#39;s Facebook Business Page with an attached Instagram Professional account to respond to DMs automatically.
                    </p>

                    <Button
                      variant="outline"
                      onClick={() => setIsInstagramModalOpen(true)}
                      className="w-full border-[#E1306C]/40 text-[#E1306C] hover:bg-[#E1306C]/10"
                    >
                      Connect Meta Page
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* QR Code / Pairing Code Scan Modal */}
          <Dialog open={isQrModalOpen} onOpenChange={setIsQrModalOpen}>
            <DialogContent onClose={() => setIsQrModalOpen(false)}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-[#25D366]" />
                  Connect WhatsApp Business
                </DialogTitle>
                <DialogDescription>
                  Link your business phone using either a QR code scan or an 8-character pairing code.
                </DialogDescription>
              </DialogHeader>

              {/* Mode switch */}
              <div className="flex rounded-lg bg-slate-900 p-1 border border-slate-800 my-2">
                <button
                  type="button"
                  onClick={() => setWhatsappAuthMode('qr')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1.5 ${
                    whatsappAuthMode === 'qr'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" /> Scan QR Code
                </button>
                <button
                  type="button"
                  onClick={() => setWhatsappAuthMode('code')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-all flex items-center justify-center gap-1.5 ${
                    whatsappAuthMode === 'code'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" /> Link with Phone Number
                </button>
              </div>

              {whatsappAuthMode === 'qr' ? (
                <div className="flex flex-col items-center justify-center p-6 bg-slate-950 rounded-xl border border-slate-800 my-2 min-h-64">
                  {channelActionBusy ? (
                    <div className="flex flex-col items-center gap-3 text-slate-300">
                      <RefreshCw className="h-7 w-7 animate-spin text-emerald-400" />
                      <span className="text-sm">Requesting a live WhatsApp pairing QR…</span>
                    </div>
                  ) : qrCode ? (
                    <div className="flex flex-col items-center gap-4">
                      <img
                        src={qrCode.startsWith('data:') ? qrCode : `data:image/png;base64,${qrCode}`}
                        alt="WhatsApp device pairing QR code"
                        loading="eager"
                        decoding="async"
                        className="h-48 w-48 rounded-xl bg-white p-2 shadow-lg"
                      />
                      <p className="max-w-xs text-center text-xs text-slate-400">
                        Open WhatsApp on your phone &gt; Settings &gt; Linked Devices &gt; Link a Device and point the camera here.
                      </p>
                      <Button variant="secondary" size="sm" onClick={() => void openWhatsAppSetup()}>
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh QR
                      </Button>
                    </div>
                  ) : (
                    <div className="max-w-sm text-center text-sm text-slate-400">
                      {channelActionError || 'Generating WhatsApp pairing QR code…'}
                      <Button variant="secondary" size="sm" className="mx-auto mt-4" onClick={() => void openWhatsAppSetup()}>
                        Generate QR Code
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 my-2 space-y-4">
                  <form onSubmit={handleRequestPairingCode} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        WhatsApp Phone Number (with Country Code)
                      </label>
                      <Input
                        placeholder="e.g. 919876543210 or 14155552671"
                        value={pairingPhone}
                        onChange={(e) => setPairingPhone(e.target.value)}
                        required
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        Do not include + or spaces. Example: 91 followed by 10-digit Indian number.
                      </p>
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isRequestingPairingCode}
                      className="w-full bg-[#25D366] hover:bg-[#20ba59] text-slate-950 font-bold"
                    >
                      {isRequestingPairingCode ? (
                        <>
                          <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Generating Code…
                        </>
                      ) : (
                        'Get 8-Character Pairing Code'
                      )}
                    </Button>
                  </form>

                  {pairingCodeResult && (
                    <div className="p-4 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-center space-y-2">
                      <span className="text-xs text-emerald-400 font-medium">Your WhatsApp Pairing Code:</span>
                      <div className="font-mono text-2xl font-bold tracking-widest text-white py-1">
                        {pairingCodeResult.length === 8
                          ? `${pairingCodeResult.slice(0, 4)} - ${pairingCodeResult.slice(4)}`
                          : pairingCodeResult}
                      </div>
                      <p className="text-[11px] text-slate-300">
                        In WhatsApp: Settings &gt; Linked Devices &gt; Link a Device &gt; Link with phone number instead &gt; enter this code.
                      </p>
                    </div>
                  )}

                  {channelActionError && (
                    <p className="text-xs text-rose-400">{channelActionError}</p>
                  )}
                </div>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={() => setIsQrModalOpen(false)}>
                  Close
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={isInstagramModalOpen} onOpenChange={setIsInstagramModalOpen}>
            <DialogContent onClose={() => setIsInstagramModalOpen(false)}>
              <form onSubmit={connectInstagram}>
                <DialogHeader>
                  <DialogTitle>Connect Instagram Messaging</DialogTitle>
                  <DialogDescription>Enter a Meta Page ID and its Page Access Token. Tokens are sent directly to the API and are not returned to the dashboard.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div>
                    <label htmlFor="instagram-page-id" className="mb-1.5 block text-xs font-medium text-slate-300">Meta Page ID</label>
                    <Input id="instagram-page-id" required value={instagramPageId} onChange={(event) => setInstagramPageId(event.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="instagram-access-token" className="mb-1.5 block text-xs font-medium text-slate-300">Page Access Token</label>
                    <Input id="instagram-access-token" type="password" autoComplete="off" required value={instagramAccessToken} onChange={(event) => setInstagramAccessToken(event.target.value)} />
                  </div>
                  {channelActionError && <p role="alert" className="text-sm text-rose-300">{channelActionError}</p>}
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsInstagramModalOpen(false)}>Cancel</Button>
                  <Button type="submit" variant="primary" disabled={channelActionBusy}>{channelActionBusy ? 'Connecting…' : 'Save connection'}</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </TabsContent>
        </fieldset>
      </Tabs>
    </div>
  );
}

export default function BusinessDetailPage() {
  return (
    <React.Suspense fallback={<div aria-busy="true" aria-label="Loading business settings"><BusinessDetailSkeleton /></div>}>
      <BusinessDetailContent />
    </React.Suspense>
  );
}
