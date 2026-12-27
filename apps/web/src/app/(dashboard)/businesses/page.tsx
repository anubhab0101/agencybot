'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Building2,
  Search,
  PlusCircle,
  Clock,
  Sparkles,
  CheckCircle,
  PauseCircle,
  ExternalLink,
  Bot,
  MessageSquare,
  Wrench,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { useAgencyStore } from '@/lib/store';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { Badge } from '@/ui/Badge';
import { Input } from '@/ui/Input';
import { Switch } from '@/ui/Switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/ui/Dialog';
import { Select } from '@/ui/Select';
import { Textarea } from '@/ui/Textarea';
import { Alert } from '@/ui/Alert';
import { readSession } from '@/lib/session';
import { CardGridSkeleton } from '@/ui/Skeleton';

export default function BusinessesPage() {
  const { businesses, setBusinessActive, addBusiness, dataLoad } = useAgencyStore();
  const [searchTerm, setSearchTerm] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | 'ACTIVE' | 'PAUSED'>('ALL');
  const [isCreateOpen, setIsCreateOpen] = React.useState(false);
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  const [canManageBusinesses, setCanManageBusinesses] = React.useState(demoMode);
  const [isSaving, setIsSaving] = React.useState(false);
  const [pendingStatusId, setPendingStatusId] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState('');
  const [actionError, setActionError] = React.useState('');

  React.useEffect(() => {
    const role = readSession()?.user.role;
    setCanManageBusinesses(demoMode || role === 'SUPERADMIN' || role === 'AGENCY_ADMIN');
  }, [demoMode]);

  // New Business form state
  const [name, setName] = React.useState('');
  const [industry, setIndustry] = React.useState('Healthcare / Dental');
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [tone, setTone] = React.useState<'FORMAL' | 'FRIENDLY' | 'CASUAL' | 'EMPATHETIC'>('FRIENDLY');
  const [customInstructions, setCustomInstructions] = React.useState('');

  const filtered = businesses.filter((biz) => {
    const matchesSearch =
      biz.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      biz.industry.toLowerCase().includes(searchTerm.toLowerCase()) ||
      biz.address.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || biz.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isSaving) return;
    setFormError('');
    setIsSaving(true);
    try {
      await addBusiness({
        name: name.trim(),
        industry,
        address: address.trim(),
        phone: phone.trim(),
        email: email.trim(),
        timezone: 'UTC',
        aiPersona: {
          tone,
          defaultLanguage: 'English',
          supportedLanguages: ['English'],
          customInstructions: customInstructions.trim(),
        },
      });
      setIsCreateOpen(false);
      setName('');
      setAddress('');
      setPhone('');
      setEmail('');
      setCustomInstructions('');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not create this business. Try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleActivationChange = async (businessId: string, active: boolean) => {
    setActionError('');
    setPendingStatusId(businessId);
    try {
      await setBusinessActive(businessId, active);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update business activation.');
    } finally {
      setPendingStatusId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2">
            <Building2 className="w-7 h-7 text-emerald-400" />
            Client Businesses
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure omnichannel AI personalities, operational parameters, and business tools per tenant.
          </p>
        </div>

        {canManageBusinesses && (
          <Button
            onClick={() => { setFormError(''); setIsCreateOpen(true); }}
            variant="primary"
            className="shadow-lg shadow-emerald-950/50"
          >
            <PlusCircle className="w-4 h-4 mr-2" />
            Add Business Client
          </Button>
        )}
      </div>

      {actionError && <Alert variant="destructive" title="Business update failed">{actionError}</Alert>}
      {dataLoad.businesses.status === 'error' && <Alert variant="destructive" title="Businesses unavailable">{dataLoad.businesses.error}</Alert>}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Input
            icon={<Search className="w-4 h-4" />}
            placeholder="Search by business name, industry, or location..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={statusFilter === 'ALL' ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setStatusFilter('ALL')}
          >
            All ({businesses.length})
          </Button>
          <Button
            variant={statusFilter === 'ACTIVE' ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setStatusFilter('ACTIVE')}
          >
            Active ({businesses.filter((b) => b.status === 'ACTIVE').length})
          </Button>
          <Button
            variant={statusFilter === 'PAUSED' ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setStatusFilter('PAUSED')}
          >
            Paused ({businesses.filter((b) => b.status === 'PAUSED').length})
          </Button>
        </div>
      </div>

      {(dataLoad.businesses.status === 'idle' || dataLoad.businesses.status === 'loading') && businesses.length === 0 ? (
        <div aria-busy="true" aria-label="Loading business list"><CardGridSkeleton count={4} /></div>
      ) : dataLoad.businesses.status === 'ready' && filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-400">No businesses match these filters.</p>
      ) : null}

      {/* Businesses Grid */}
      {!((dataLoad.businesses.status === 'idle' || dataLoad.businesses.status === 'loading') && businesses.length === 0) && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filtered.map((biz) => (
          <Card
            key={biz.id}
            className="border-slate-800 bg-slate-900/60 hover:border-slate-700 transition-all flex flex-col justify-between"
          >
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle className="text-lg text-white hover:text-emerald-300 transition-colors">
                      <Link href={`/businesses/${biz.id}`}>{biz.name}</Link>
                    </CardTitle>
                    {biz.status === 'ACTIVE' ? (
                      <Badge variant="emerald" size="sm">
                        <CheckCircle className="w-3 h-3 mr-1" /> Active
                      </Badge>
                    ) : (
                      <Badge variant="warning" size="sm">
                        <PauseCircle className="w-3 h-3 mr-1" /> Paused
                      </Badge>
                    )}
                  </div>
                  <CardDescription className="text-xs text-emerald-400 font-medium mt-1">
                    {biz.industry} • {biz.timezone}
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                  {canManageBusinesses && (
                    <Switch
                      checked={biz.status === 'ACTIVE'}
                      disabled={pendingStatusId === biz.id}
                      onCheckedChange={(checked) => void handleActivationChange(biz.id, checked)}
                    />
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 text-xs">
              <p className="text-slate-300 line-clamp-2">{biz.description}</p>

              {/* Connected Channels & Tools */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                    Live Channels
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {biz.channels.whatsapp.connected ? (
                      <Badge variant="whatsapp" size="sm">
                        WhatsApp Active
                      </Badge>
                    ) : (
                      <Badge variant="outline" size="sm">
                        WA Offline
                      </Badge>
                    )}
                    {biz.channels.instagram.connected ? (
                      <Badge variant="instagram" size="sm">
                        Instagram Active
                      </Badge>
                    ) : (
                      <Badge variant="outline" size="sm">
                        IG Offline
                      </Badge>
                    )}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                    AI Persona Tone
                  </span>
                  <Badge variant="secondary" size="sm">
                    {biz.aiPersona.tone} Tone ({biz.aiPersona.defaultLanguage})
                  </Badge>
                </div>
              </div>

              {/* Metrics bar */}
              <div className="grid grid-cols-3 gap-2 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800 text-center">
                <div>
                  <span className="text-[10px] text-slate-400 block">Messages</span>
                  <span className="font-bold text-slate-200">
                    {biz.metrics.messagesCount?.toLocaleString() ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">AI Resolution</span>
                  <span className="font-bold text-emerald-400">
                    {biz.metrics.aiResolutionRate === null ? 'Unavailable' : `${biz.metrics.aiResolutionRate}%`}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Bookings</span>
                  <span className="font-bold text-sky-400">
                    {biz.metrics.appointmentsBooked ?? '—'}
                  </span>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center justify-between pt-2">
                <span className="text-[11px] text-slate-400">
                  {biz.address.split(',')[0]}
                </span>
                <Link href={`/businesses/${biz.id}`}>
                  <Button variant="outline" size="sm" className="h-8 gap-1 text-xs">
                    Configure Agent <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      )}

      {/* Add Business Modal */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent onClose={() => setIsCreateOpen(false)}>
          <form onSubmit={handleCreate}>
            <DialogHeader>
              <DialogTitle>Add New Business Client</DialogTitle>
              <DialogDescription>
                Create a business workspace and its starter AI configuration.
              </DialogDescription>
            </DialogHeader>
            {formError && <Alert variant="destructive" title="Could not create business">{formError}</Alert>}

            <div className="space-y-3 py-2 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Business Name *
                </label>
                <Input
                  required
                  placeholder="e.g. Apex Health Clinic"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Industry
                  </label>
                  <Select
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                  >
                    <option value="Healthcare / Dental">Healthcare / Dental</option>
                    <option value="Wellness & Spa">Wellness & Spa</option>
                    <option value="Automotive">Automotive</option>
                    <option value="Real Estate">Real Estate</option>
                    <option value="Restaurant">Restaurant</option>
                    <option value="Legal & Financial">Legal & Financial</option>
                  </Select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Tone of Voice
                  </label>
                  <Select
                    value={tone}
                    onChange={(e) =>
                      setTone(e.target.value as 'FORMAL' | 'FRIENDLY' | 'CASUAL' | 'EMPATHETIC')
                    }
                  >
                    <option value="FRIENDLY">Friendly</option>
                    <option value="FORMAL">Formal</option>
                    <option value="EMPATHETIC">Empathetic</option>
                    <option value="CASUAL">Casual</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Phone
                  </label>
                  <Input
                    placeholder="+1 (555) 000-0000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Email
                  </label>
                  <Input
                    placeholder="contact@business.com"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Address
                </label>
                <Input
                  placeholder="Street Address, City, State ZIP"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Custom AI Knowledge / Guardrails
                </label>
                <Textarea
                  placeholder="e.g. Always check schedule availability for consultations. Never quote exact surgery costs without in-person scan."
                  value={customInstructions}
                  onChange={(e) => setCustomInstructions(e.target.value)}
                  rows={3}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={isSaving}>
                {isSaving ? 'Creating business…' : 'Create business'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
