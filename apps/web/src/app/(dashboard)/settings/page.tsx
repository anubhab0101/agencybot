'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Settings,
  ShieldCheck,
  Bell,
  Sparkles,
  Server,
  CheckCircle2,
  Lock,
  Volume2,
  ArrowRight,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { Switch } from '@/ui/Switch';
import { Alert } from '@/ui/Alert';
import {
  isAudioAlertsEnabled,
  setAudioAlertsEnabled,
  useAudioAlert,
} from '@/hooks/useAudioAlert';

export default function SettingsPage() {
  const [soundAlerts, setSoundAlerts] = React.useState(true);
  const [saved, setSaved] = React.useState(false);
  const { playAlertSound } = useAudioAlert();

  React.useEffect(() => {
    setSoundAlerts(isAudioAlertsEnabled());
  }, []);

  const handleToggleSoundAlerts = (enabled: boolean) => {
    setSoundAlerts(enabled);
    setAudioAlertsEnabled(enabled);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2">
            <Settings className="w-7 h-7 text-emerald-400" />
            Workspace &amp; Platform Settings
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Operator notification preferences and server-managed AI &amp; messaging provider configuration.
          </p>
        </div>

        {saved && (
          <span className="text-xs text-emerald-400 flex items-center gap-1 font-semibold animate-fade-in">
            <CheckCircle2 className="w-4 h-4" /> Preferences Saved
          </span>
        )}
      </div>

      <Alert variant="info" title="Server-Managed Credentials">
        API keys, webhook signing secrets, and provider tokens are configured exclusively via backend environment
        variables (<code className="text-xs">NVIDIA_API_KEY</code>, <code className="text-xs">EVOLUTION_API_KEY</code>,
        <code className="text-xs">EVOLUTION_WEBHOOK_SECRET</code>, <code className="text-xs">INSTAGRAM_APP_SECRET</code>)
        and are never exposed to or stored in the browser.
      </Alert>

      <div className="space-y-6">
        {/* NVIDIA NIM AI Engine */}
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              NVIDIA NIM Core LLM Engine
            </CardTitle>
            <CardDescription>
              Default reasoning, vision, and embedding models used for autonomous WhatsApp &amp; Instagram dialogues.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="block text-xs text-slate-400 mb-1">Chat / Reasoning Model</span>
                <span className="font-mono text-xs text-emerald-400">nvidia/nemotron-3.5-super</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="block text-xs text-slate-400 mb-1">Vision Model</span>
                <span className="font-mono text-xs text-emerald-400">nvidia/nemotron-3.5-super-vl</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="block text-xs text-slate-400 mb-1">RAG Embedding Model (1024-dim)</span>
                <span className="font-mono text-xs text-emerald-400">nvidia/nv-embedqa-e5-v5</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
              <p className="text-xs text-slate-400">
                Customize tone, language, custom instructions, and enabled tools per business from the Businesses page.
              </p>
              <Link href="/businesses">
                <Button variant="secondary" size="sm">
                  Configure Business AI <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Messaging Infrastructure */}
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Server className="w-4 h-4 text-[#25D366]" />
              Messaging Integrations &amp; Webhook Security
            </CardTitle>
            <CardDescription>
              WhatsApp (In-App Baileys Engine) and Instagram (Meta Graph API) connections are provisioned per business.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1.5">
                <div className="flex items-center gap-2 text-white font-medium">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  WhatsApp (Baileys Engine)
                </div>
                <p className="text-xs text-slate-400">
                  Runs directly in AgencyBot with multi-tenant auth sessions, QR login, and phone pairing codes.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1.5">
                <div className="flex items-center gap-2 text-white font-medium">
                  <Lock className="w-4 h-4 text-emerald-400" />
                  Instagram (Meta Graph API)
                </div>
                <p className="text-xs text-slate-400">
                  Inbound webhooks are verified using HMAC-SHA256 (<code className="text-slate-300">x-hub-signature-256</code>)
                  against the raw request body.
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Link href="/channels">
                <Button variant="secondary" size="sm">
                  Manage Channels <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Alerts & Sound */}
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-400" />
              Notifications &amp; Sound Dispatch
            </CardTitle>
            <CardDescription>
              Configure audible chimes in this browser when an urgent human takeover or new message arrives.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
              <div>
                <span className="text-sm font-semibold text-white block">
                  Audio Alerts for Human Takeover &amp; Messages
                </span>
                <span className="text-xs text-slate-400">
                  Plays an alert chime when a conversation escalates to a human operator. Stored locally in this browser.
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => playAlertSound('takeover', true)}
                >
                  <Volume2 className="w-3.5 h-3.5 mr-1.5" />
                  Test Sound
                </Button>
                <Switch checked={soundAlerts} onCheckedChange={handleToggleSoundAlerts} />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
