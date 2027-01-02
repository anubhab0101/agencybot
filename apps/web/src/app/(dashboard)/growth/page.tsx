'use client';

import * as React from 'react';
import {
  TrendingUp,
  Send,
  Bell,
  Clock,
  Copy,
  CheckCircle2,
  Link2,
  HelpCircle,
  MessageSquare,
  Sparkles,
  Megaphone,
  QrCode,
} from 'lucide-react';
import { useAgencyStore } from '@/lib/store';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { Badge } from '@/ui/Badge';
import { Input } from '@/ui/Input';
import { Textarea } from '@/ui/Textarea';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { Alert } from '@/ui/Alert';
import { Skeleton } from '@/ui/Skeleton';

export default function GrowthPage() {
  const { businesses, selectedBusinessId } = useAgencyStore();
  const activeBusinessId =
    selectedBusinessId !== 'ALL' ? selectedBusinessId : businesses[0]?.id || '';
  const activeBusiness = businesses.find((b) => b.id === activeBusinessId);

  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [successMsg, setSuccessMsg] = React.useState('');

  // Analytics & settings
  const [analytics, setAnalytics] = React.useState<{
    followUpsEnabled: boolean;
    dailySummaryEnabled: boolean;
    upiId: string;
    totalConversations: number;
    aiResolvedCount: number;
    aiResolutionRate: number;
    totalAppointments: number;
    totalOrders: number;
    totalLeads: number;
    peakHours: Array<{ hour: number; count: number }>;
    topUnansweredQuestions: Array<{ question: string; count: number }>;
  } | null>(null);
  const [followUpsEnabled, setFollowUpsEnabled] = React.useState(false);
  const [dailySummaryEnabled, setDailySummaryEnabled] = React.useState(true);
  const [upiId, setUpiId] = React.useState('');
  const [isSavingSettings, setIsSavingSettings] = React.useState(false);
  const [isSendingSummary, setIsSendingSummary] = React.useState(false);

  // Broadcasts
  const [campaigns, setCampaigns] = React.useState<
    Array<{
      id: string;
      message: string;
      status: string;
      totalRecipients: number;
      sentCount: number;
      failedCount: number;
      pendingCount: number;
      dailyLimit: number;
      sentToday: number;
      createdAt: string;
    }>
  >([]);
  const [broadcastMsg, setBroadcastMsg] = React.useState('');
  const [broadcastSegment, setBroadcastSegment] = React.useState<'LATEST' | 'OPEN' | 'RECENT_30D'>('LATEST');
  const [broadcastMediaUrl, setBroadcastMediaUrl] = React.useState('');
  const [broadcastMediaType, setBroadcastMediaType] = React.useState<'IMAGE' | 'PDF'>('IMAGE');
  const [isStartingBroadcast, setIsStartingBroadcast] = React.useState(false);

  // Onboarding link
  const [onboardingUrl, setOnboardingUrl] = React.useState('');
  const [isGeneratingLink, setIsGeneratingLink] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);

  const loadData = React.useCallback(async () => {
    if (!activeBusinessId) return;
    setIsLoading(true);
    setError('');
    try {
      const [statsRes, broadcastRes] = await Promise.all([
        api.getAnalytics(activeBusinessId),
        api.getBroadcastStatus(activeBusinessId),
      ]);
      setAnalytics(statsRes);
      setFollowUpsEnabled(Boolean(statsRes.followUpsEnabled));
      setDailySummaryEnabled(Boolean(statsRes.dailySummaryEnabled));
      setUpiId(statsRes.upiId || '');
      setCampaigns(Array.isArray(broadcastRes?.campaigns) ? broadcastRes.campaigns : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load growth & automation data.');
    } finally {
      setIsLoading(false);
    }
  }, [activeBusinessId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const showToast = (msg: string) => {
    setSuccessMsg(msg);
    window.setTimeout(() => setSuccessMsg(''), 4000);
  };

  const handleSaveSettings = async () => {
    if (!activeBusinessId) return;
    setIsSavingSettings(true);
    setError('');
    try {
      await api.updateAutomationSettings(
        {
          followUpsEnabled,
          dailySummaryEnabled,
          upiId: upiId.trim(),
        },
        activeBusinessId,
      );
      showToast('Automation & UPI settings saved!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save automation settings.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSendTestSummary = async () => {
    if (!activeBusinessId) return;
    setIsSendingSummary(true);
    setError('');
    try {
      const res = await api.sendDailySummaryNow(activeBusinessId);
      if (res.sent) {
        showToast('Test 6:00 AM Summary sent to owner WhatsApp!');
      } else {
        setError(res.reason || 'Summary could not be sent right now.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send test summary.');
    } finally {
      setIsSendingSummary(false);
    }
  };

  const handleStartBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId || !broadcastMsg.trim()) return;
    setIsStartingBroadcast(true);
    setError('');
    try {
      const res = await api.startBroadcast(
        {
          message: broadcastMsg.trim(),
          targetSegment: broadcastSegment,
          ...(broadcastMediaUrl.trim()
            ? { mediaUrl: broadcastMediaUrl.trim(), mediaType: broadcastMediaType }
            : {}),
        },
        activeBusinessId,
      );
      setBroadcastMsg('');
      setBroadcastMediaUrl('');
      showToast(
        `Broadcast queued for ${res.totalRecipients} customer(s) (max ${res.dailyLimit}/day, 15s/30s delay).`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not launch broadcast campaign.');
    } finally {
      setIsStartingBroadcast(false);
    }
  };

  const handleGenerateOnboardingLink = async () => {
    if (!activeBusinessId) return;
    setIsGeneratingLink(true);
    setError('');
    try {
      const res = await api.createOnboardingLink(activeBusinessId);
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      setOnboardingUrl(`${origin}${res.path}`);
      showToast('Self-service onboarding link generated (valid 7 days).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate onboarding link.');
    } finally {
      setIsGeneratingLink(false);
    }
  };

  const handleCopyLink = async () => {
    if (!onboardingUrl) return;
    try {
      await navigator.clipboard.writeText(onboardingUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setError('Could not copy link automatically. Please copy it manually.');
    }
  };

  const maxPeak = Math.max(1, ...(analytics?.peakHours || []).map((p) => p.count));

  if (!activeBusinessId) {
    return (
      <div className="max-w-4xl mx-auto py-12 text-center space-y-2">
        <h1 className="text-xl font-bold text-white">Select a Business First</h1>
        <p className="text-sm text-slate-400">
          Choose a business from the top selector to manage follow-ups, broadcasts, analytics, and onboarding links.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2">
            <TrendingUp className="w-7 h-7 text-emerald-400" />
            Growth &amp; Automation
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {activeBusiness?.name || 'Active Business'} • Smart follow-ups, 6 AM owner summaries, rate-limited broadcasts &amp; analytics.
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadData()} disabled={isLoading}>
          Refresh
        </Button>
      </div>

      {error && <Alert variant="destructive" title="Action failed">{error}</Alert>}
      {successMsg && (
        <Alert variant="success" title="Done">
          {successMsg}
        </Alert>
      )}

      {/* Analytics KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              AI Resolution Rate
            </span>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-emerald-400">
              {isLoading ? <Skeleton className="h-8 w-20" /> : `${analytics?.aiResolutionRate ?? 0}%`}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {analytics ? `${analytics.aiResolvedCount} / ${analytics.totalConversations} chats` : '—'}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Appointments
            </span>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-white">
              {isLoading ? <Skeleton className="h-8 w-14" /> : analytics?.totalAppointments ?? 0}
            </div>
            <p className="text-xs text-slate-400 mt-1">Scheduled via BisbBot</p>
          </CardContent>
        </Card>
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Orders Captured
            </span>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-white">
              {isLoading ? <Skeleton className="h-8 w-14" /> : analytics?.totalOrders ?? 0}
            </div>
            <p className="text-xs text-slate-400 mt-1">Direct WhatsApp sales</p>
          </CardContent>
        </Card>
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Leads Captured
            </span>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-sky-400">
              {isLoading ? <Skeleton className="h-8 w-14" /> : analytics?.totalLeads ?? 0}
            </div>
            <p className="text-xs text-slate-400 mt-1">Saved to CRM</p>
          </CardContent>
        </Card>
      </div>

      {/* Automation Controls & Self-Service Onboarding */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Bell className="w-4 h-4 text-emerald-400" />
              Automation, 6:00 AM Summary &amp; UPI QR
            </CardTitle>
            <CardDescription>
              Configure silent-buyer follow-ups, daily owner WhatsApp reports, and your editable UPI ID.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between p-3 rounded-lg border border-slate-800 bg-slate-950/60">
              <div>
                <div className="text-sm font-medium text-white">Smart Follow-Ups (1h → 24h → 72h)</div>
                <div className="text-xs text-slate-400">
                  Max 3 gentle reminders to silent buyers. Stops automatically if customer replies.
                </div>
              </div>
              <Switch checked={followUpsEnabled} onCheckedChange={setFollowUpsEnabled} />
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-slate-800 bg-slate-950/60">
              <div>
                <div className="text-sm font-medium text-white">Daily Owner Summary at 6:00 AM</div>
                <div className="text-xs text-slate-400">
                  Sends chats, leads, bookings &amp; unanswered queries via ASAYLESTECH WhatsApp (with fallback).
                </div>
              </div>
              <Switch checked={dailySummaryEnabled} onCheckedChange={setDailySummaryEnabled} />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Business UPI ID (blank = QR disabled)
              </label>
              <Input
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="yourname@upi"
              />
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <Button variant="primary" onClick={() => void handleSaveSettings()} disabled={isSavingSettings}>
                <Sparkles className="w-4 h-4 mr-2" />
                {isSavingSettings ? 'Saving…' : 'Save Automation Settings'}
              </Button>
              <Button variant="outline" onClick={() => void handleSendTestSummary()} disabled={isSendingSummary}>
                <Clock className="w-4 h-4 mr-2" />
                {isSendingSummary ? 'Sending…' : 'Send Test 6 AM Summary Now'}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Link2 className="w-4 h-4 text-sky-400" />
              Self-Service Seller Onboarding Link
            </CardTitle>
            <CardDescription>
              Share a secure 7-day setup link so a seller can fill details, add FAQs, and scan their own WhatsApp QR without admin login.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button variant="secondary" onClick={() => void handleGenerateOnboardingLink()} disabled={isGeneratingLink}>
              <QrCode className="w-4 h-4 mr-2" />
              {isGeneratingLink ? 'Generating…' : 'Generate 7-Day Onboarding Link'}
            </Button>

            {onboardingUrl && (
              <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                <div className="text-xs font-medium text-emerald-300">Shareable Setup URL:</div>
                <div className="flex gap-2">
                  <Input readOnly value={onboardingUrl} className="text-xs" />
                  <Button variant="outline" size="sm" onClick={() => void handleCopyLink()}>
                    {copiedLink ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
            )}

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-400 space-y-1">
              <div className="font-semibold text-slate-200">What the seller completes:</div>
              <div>1. Business details, phone, email, optional UPI ID &amp; GSTIN</div>
              <div>2. Initial FAQs &amp; pricing notes (added to Knowledge Base)</div>
              <div>3. Live WhatsApp QR scan to connect their own number</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Broadcast Campaigns */}
      <Card className="border-slate-800 bg-slate-900/60">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-amber-400" />
                Rate-Limited Broadcast Campaigns
              </CardTitle>
              <CardDescription>
                Safe anti-ban pacing: alternating <strong>15s → 30s → 15s → 30s</strong> delay, max <strong>70 latest customers/day</strong>. Remaining contacts continue automatically next day.
              </CardDescription>
            </div>
            <Badge variant="emerald" size="sm">Max 70/day • 15s/30s Pacing</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={(e) => void handleStartBroadcast(e)} className="space-y-4">
            <Textarea
              value={broadcastMsg}
              onChange={(e) => setBroadcastMsg(e.target.value)}
              rows={3}
              placeholder="Write your WhatsApp broadcast message (e.g., festival offer, restock update, new catalog)..."
              required
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Target Segment</label>
                <Select
                  value={broadcastSegment}
                  onChange={(e) => setBroadcastSegment(e.target.value as 'LATEST' | 'OPEN' | 'RECENT_30D')}
                >
                  <option value="LATEST">Latest Customers (Newest first)</option>
                  <option value="OPEN">Open Conversations</option>
                  <option value="RECENT_30D">Active in Last 30 Days</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Optional Media URL (https://)</label>
                <Input
                  value={broadcastMediaUrl}
                  onChange={(e) => setBroadcastMediaUrl(e.target.value)}
                  placeholder="https://... (optional)"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Media Type</label>
                <Select
                  value={broadcastMediaType}
                  onChange={(e) => setBroadcastMediaType(e.target.value as 'IMAGE' | 'PDF')}
                >
                  <option value="IMAGE">Image</option>
                  <option value="PDF">PDF Document</option>
                </Select>
              </div>
            </div>
            <Button type="submit" variant="primary" disabled={isStartingBroadcast || !broadcastMsg.trim()}>
              <Send className="w-4 h-4 mr-2" />
              {isStartingBroadcast ? 'Queueing…' : 'Launch Staggered Broadcast'}
            </Button>
          </form>

          {campaigns.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Recent Campaigns
              </div>
              <div className="space-y-2">
                {campaigns.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-lg border border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 max-w-xl">
                      <div className="text-slate-200 font-medium line-clamp-1">{c.message}</div>
                      <div className="text-slate-500">
                        {new Date(c.createdAt).toLocaleString()} • Daily cap: {c.dailyLimit}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant={c.status === 'COMPLETED' ? 'emerald' : 'warning'} size="sm">
                        {c.status}
                      </Badge>
                      <span className="text-slate-300">
                        Sent {c.sentCount}/{c.totalRecipients}
                        {c.pendingCount > 0 ? ` (${c.pendingCount} queued)` : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Peak Hours & Top Unanswered Questions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-400" />
              Peak Inquiry Hours
            </CardTitle>
            <CardDescription>When customers message you most frequently</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : !analytics?.peakHours?.length ? (
              <p className="text-xs text-slate-400 py-6 text-center">No inquiry timestamps recorded yet.</p>
            ) : (
              <div className="flex items-end gap-1.5 h-36 pt-4">
                {analytics.peakHours.map((slot) => (
                  <div key={slot.hour} className="flex-1 flex flex-col items-center gap-1 min-w-[16px]">
                    <div
                      className="w-full rounded-t bg-emerald-500/70 hover:bg-emerald-400 transition-all"
                      style={{ height: `${Math.max(8, Math.round((slot.count / maxPeak) * 100))}%` }}
                      title={`${slot.hour}:00 — ${slot.count} msgs`}
                    />
                    <span className="text-[10px] text-slate-500">{slot.hour}h</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-amber-400" />
              Top Unanswered / Handed-Off Questions
            </CardTitle>
            <CardDescription>Add these to your Knowledge Base to raise AI resolution rate</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : !analytics?.topUnansweredQuestions?.length ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No unanswered questions detected yet. Nice work!
              </p>
            ) : (
              <div className="space-y-2">
                {analytics.topUnansweredQuestions.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg border border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-slate-200 line-clamp-2">{item.question}</span>
                    <Badge variant="outline" size="sm">{item.count}x</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
