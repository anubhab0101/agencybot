'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import { Bot, CheckCircle2, QrCode, RefreshCw, ArrowRight, ArrowLeft } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Textarea } from '@/ui/Textarea';
import { Alert } from '@/ui/Alert';

export default function PublicOnboardingPage() {
  const params = useParams();
  const token = String(params.token || '');

  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const [businessName, setBusinessName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [upiId, setUpiId] = React.useState('');
  const [gstin, setGstin] = React.useState('');
  const [faqTitle, setFaqTitle] = React.useState('');
  const [faqContent, setFaqContent] = React.useState('');

  const [qrCode, setQrCode] = React.useState<string | null>(null);
  const [qrLoading, setQrLoading] = React.useState(false);
  const [waConnected, setWaConnected] = React.useState(false);
  const [pairedNumber, setPairedNumber] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .onboardingGet(token)
      .then((info) => {
        if (cancelled) return;
        setBusinessName(info.businessName || '');
        setDescription(info.description || '');
        setPhone(info.phone || '');
        setEmail(info.email || '');
        setUpiId(info.upiId || '');
        setGstin(info.gstin || '');
        setFaqTitle(`${info.businessName || 'Business'} FAQs & Pricing`);
        setWaConnected(Boolean(info.whatsAppStatus?.connected));
        setPairedNumber(info.whatsAppStatus?.pairedNumber || null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'This onboarding link is invalid or expired.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  React.useEffect(() => {
    if (step !== 3 || waConnected || !qrCode) return;
    const timer = window.setInterval(async () => {
      try {
        const status = await api.onboardingStatus(token);
        if (status.connected) {
          setWaConnected(true);
          setPairedNumber(status.pairedNumber || null);
          setQrCode(null);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 3500);
    return () => window.clearInterval(timer);
  }, [step, waConnected, qrCode, token]);

  const handleSaveDetails = async () => {
    setSaving(true);
    setError('');
    try {
      await api.onboardingSave(token, {
        description,
        phone,
        email,
        upiId,
        gstin,
      });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save business details.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFaqs = async () => {
    setSaving(true);
    setError('');
    try {
      if (faqContent.trim()) {
        await api.onboardingSave(token, { faqTitle, faqContent });
      }
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save FAQs.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateQr = async () => {
    setQrLoading(true);
    setError('');
    try {
      const res = await api.onboardingQr(token);
      setQrCode(res.qrCode || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate WhatsApp QR code.');
    } finally {
      setQrLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-300 text-sm">
        Loading your BisbBot setup wizard…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center">
            <Bot className="w-5 h-5 text-slate-950" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">
              BisbBot Quick Setup — {businessName || 'Your Business'}
            </h1>
            <p className="text-xs text-slate-400">
              Complete these 3 quick steps to launch your AI WhatsApp assistant.
            </p>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-3 gap-2 text-xs">
          {[
            { num: 1, label: '1. Business Details' },
            { num: 2, label: '2. FAQs & Pricing' },
            { num: 3, label: '3. Scan WhatsApp' },
          ].map((s) => (
            <div
              key={s.num}
              className={`rounded-lg px-3 py-2 text-center border font-medium ${
                step === s.num
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : step > s.num
                    ? 'border-emerald-500/30 bg-slate-900 text-emerald-400'
                    : 'border-slate-800 bg-slate-900/50 text-slate-500'
              }`}
            >
              {s.label}
            </div>
          ))}
        </div>

        {error && <Alert variant="destructive" title="Setup issue">{error}</Alert>}

        {step === 1 && (
          <Card className="border-slate-800 bg-slate-900/70">
            <CardHeader>
              <CardTitle className="text-base">Step 1: Business Details &amp; Payment Info</CardTitle>
              <CardDescription>
                Fill in your details so BisbBot answers customers accurately and creates clean quotations.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Business Description</label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="What products or services do you offer?"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">WhatsApp / Support Phone</label>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 9876543210" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Business Email</label>
                  <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hello@business.com" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">UPI ID (optional, for QR payments)</label>
                  <Input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="yourname@upi" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">GSTIN (optional, for PDF quotes)</label>
                  <Input value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="22AAAAA0000A1Z5" />
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <Button variant="primary" onClick={() => void handleSaveDetails()} disabled={saving}>
                  {saving ? 'Saving…' : 'Save & Continue'}
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 2 && (
          <Card className="border-slate-800 bg-slate-900/70">
            <CardHeader>
              <CardTitle className="text-base">Step 2: Add FAQs &amp; Pricing</CardTitle>
              <CardDescription>
                Paste your common customer questions, product prices, delivery terms, or timings.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Title</label>
                <Input value={faqTitle} onChange={(e) => setFaqTitle(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">FAQs, Prices &amp; Details</label>
                <Textarea
                  value={faqContent}
                  onChange={(e) => setFaqContent(e.target.value)}
                  rows={6}
                  placeholder="Example:&#10;Q: What is the price of Product A?&#10;A: Rs 500 per unit, MOQ 10 units.&#10;Q: Delivery time?&#10;A: 3-5 working days across India."
                />
              </div>
              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" onClick={() => setStep(1)}>
                  <ArrowLeft className="w-4 h-4 mr-2" /> Back
                </Button>
                <Button variant="primary" onClick={() => void handleSaveFaqs()} disabled={saving}>
                  {saving ? 'Saving…' : 'Save & Continue to WhatsApp'}
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <Card className="border-slate-800 bg-slate-900/70">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-400" />
                Step 3: Connect Your WhatsApp
              </CardTitle>
              <CardDescription>
                Open WhatsApp on your phone → Linked Devices → Link a Device, and scan the QR code below.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-center">
              {waConnected ? (
                <div className="py-8 space-y-3">
                  <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                  <h2 className="text-lg font-bold text-white">WhatsApp Connected!</h2>
                  <p className="text-sm text-slate-400">
                    {pairedNumber ? `Linked number: ${pairedNumber}. ` : ''}
                    Your BisbBot AI assistant is now live and ready to reply to customers.
                  </p>
                </div>
              ) : (
                <>
                  {qrCode ? (
                    <div className="inline-block p-4 bg-white rounded-2xl shadow-xl">
                      <img src={qrCode} alt="WhatsApp QR Code" className="w-64 h-64 mx-auto" />
                    </div>
                  ) : (
                    <div className="py-8 text-sm text-slate-400">
                      Click below to generate your WhatsApp pairing QR code.
                    </div>
                  )}
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <Button variant="ghost" onClick={() => setStep(2)}>
                      <ArrowLeft className="w-4 h-4 mr-2" /> Back
                    </Button>
                    <Button variant="primary" onClick={() => void handleGenerateQr()} disabled={qrLoading}>
                      <RefreshCw className={`w-4 h-4 mr-2 ${qrLoading ? 'animate-spin' : ''}`} />
                      {qrLoading ? 'Generating QR…' : qrCode ? 'Refresh QR Code' : 'Generate WhatsApp QR'}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
