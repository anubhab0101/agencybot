'use client';

import * as React from 'react';
import {
  CreditCard,
  PlusCircle,
  DollarSign,
  AlertTriangle,
  CheckCircle2,
  Receipt,
  Building2,
  Clock,
  XCircle,
} from 'lucide-react';
import { useAgencyStore } from '@/lib/store';
import { mockSubscriptions } from '@/lib/mockData';
import { api } from '@/lib/api';
import { readSession } from '@/lib/session';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { Badge } from '@/ui/Badge';
import { Input } from '@/ui/Input';
import { Textarea } from '@/ui/Textarea';
import { Select } from '@/ui/Select';
import { Alert } from '@/ui/Alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/ui/Table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/ui/Dialog';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { PaymentMethod, PaymentRecord, PlanTier, Subscription } from '@/types';
import { formatCurrency } from '@/lib/utils';
import { Skeleton } from '@/ui/Skeleton';

const ADMIN_ROLES = new Set(['SUPERADMIN', 'SUPER_ADMIN', 'AGENCY_ADMIN', 'ADMIN']);

export default function SubscriptionsPage() {
  const { businesses, selectedBusinessId, dataLoad } = useAgencyStore();
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  const [subscriptions, setSubscriptions] = React.useState<Subscription[]>(demoMode ? mockSubscriptions : []);
  const [isLoading, setIsLoading] = React.useState(!demoMode);
  const [actionError, setActionError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [verifyingPaymentId, setVerifyingPaymentId] = React.useState<string | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = React.useState(false);
  const [canRecordPayments, setCanRecordPayments] = React.useState(demoMode);
  const [canVerifyPayments, setCanVerifyPayments] = React.useState(demoMode);

  // Manual payment modal state
  const [selectedSubId, setSelectedSubId] = React.useState(demoMode ? mockSubscriptions[0]?.id || '' : '');
  const [amount, setAmount] = React.useState('299');
  const [method, setMethod] = React.useState<PaymentMethod>('BANK_TRANSFER');
  const [refNumber, setRefNumber] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const businessLoadStatus = dataLoad.businesses.status;

  React.useEffect(() => {
    const role = readSession()?.user?.role?.toUpperCase() || '';
    setCanRecordPayments(demoMode || ADMIN_ROLES.has(role) || role === 'BUSINESS_OWNER');
    setCanVerifyPayments(demoMode || ADMIN_ROLES.has(role));
  }, [demoMode]);

  const loadSubscriptions = React.useCallback(async () => {
    if (demoMode) return;
    if (businessLoadStatus === 'idle' || businessLoadStatus === 'loading') {
      setIsLoading(true);
      return;
    }
    const targets = selectedBusinessId === 'ALL' ? businesses : businesses.filter((business) => business.id === selectedBusinessId);
    if (targets.length === 0) {
      setSubscriptions([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setActionError('');
    try {
      const records = await Promise.all(
        targets.map(async (business) => {
          const [raw, paymentRows] = await Promise.all([
            api.getSubscription(business.id),
            api.getPayments(business.id),
          ]);
          const payments: PaymentRecord[] = (Array.isArray(paymentRows) ? paymentRows : []).map((payment: any) => ({
            id: String(payment.id),
            subscriptionId: String(payment.subscriptionId || raw.id),
            businessId: business.id,
            businessName: business.name,
            amount: Number(payment.amount || 0),
            currency: payment.currency || 'USD',
            method:
              payment.paymentMethod === 'CASH'
                ? 'CASH'
                : payment.paymentMethod === 'STRIPE'
                  ? 'STRIPE'
                  : payment.paymentMethod === 'RAZORPAY'
                    ? 'UPI'
                    : 'BANK_TRANSFER',
            referenceNumber: payment.referenceNote || '',
            notes: payment.referenceNote || '',
            status:
              payment.status === 'APPROVED'
                ? 'CONFIRMED'
                : payment.status === 'REJECTED'
                  ? 'REJECTED'
                  : 'PENDING',
            recordedAt: payment.createdAt || payment.paidAt || new Date().toISOString(),
          }));
          const planAliases: Record<string, PlanTier> = {
            FREE: 'FREE',
            STARTER: 'STARTER',
            GROWTH: 'GROWTH',
            PRO: 'PRO',
            PREMIUM: 'ENTERPRISE',
            CUSTOM: 'ENTERPRISE',
            ENTERPRISE: 'ENTERPRISE',
          };
          const plan: PlanTier = planAliases[String(raw.plan || '').toUpperCase()] || 'STARTER';
          const allowedStatuses: Subscription['status'][] = [
            'ACTIVE',
            'PAUSED',
            'PAST_DUE',
            'CANCELLED',
            'EXPIRED',
            'TRIAL',
          ];
          const status: Subscription['status'] = allowedStatuses.includes(raw.status)
            ? raw.status
            : 'ACTIVE';
          return {
            id: String(raw.id),
            businessId: business.id,
            businessName: business.name,
            plan,
            status,
            monthlyFee: Number(raw.monthlyAmount || 0),
            currency: 'USD',
            billingCycle: (['TRIAL', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'].includes(
              String(raw.billingCycle || '').toUpperCase(),
            )
              ? String(raw.billingCycle).toUpperCase()
              : raw.status === 'TRIAL'
                ? 'TRIAL'
                : 'MONTHLY') as Subscription['billingCycle'],
            nextRenewalDate: raw.renewalDate || raw.currentPeriodEnd || new Date().toISOString(),
            conversationsLimit: Number(raw.maxConversationsPerMonth || 0),
            conversationsUsed: raw.conversationsUsed === undefined ? null : Number(raw.conversationsUsed),
            payments,
          } satisfies Subscription;
        }),
      );
      setSubscriptions(records);
      setSelectedSubId((current) => (records.some((record) => record.id === current) ? current : records[0]?.id || ''));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not load billing records.');
    } finally {
      setIsLoading(false);
    }
  }, [businesses, businessLoadStatus, demoMode, selectedBusinessId]);

  React.useEffect(() => {
    void loadSubscriptions(); }
  , [loadSubscriptions]);

  const filteredSubscriptions =
    selectedBusinessId === 'ALL'
      ? subscriptions
      : subscriptions.filter((s) => s.businessId === selectedBusinessId);

  // Revenue metrics
  const totalMrr = filteredSubscriptions.reduce(
    (acc, s) => (s.status === 'ACTIVE' ? acc + s.monthlyFee : acc),
    0,
  );
  const activeSubsCount = filteredSubscriptions.filter((s) => s.status === 'ACTIVE').length;
  const overdueCount = filteredSubscriptions.filter((s) => s.status === 'PAST_DUE').length;

  const allPayments = filteredSubscriptions
    .flatMap((s) => s.payments)
    .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || !refNumber.trim()) return;

    const sub = subscriptions.find((s) => s.id === selectedSubId);
    if (!sub || isSubmitting) return;

    setActionError('');
    setIsSubmitting(true);
    try {
      if (demoMode) {
        const newPayment: PaymentRecord = {
          id: `pay-${Date.now()}`,
          subscriptionId: sub.id,
          businessId: sub.businessId,
          businessName: sub.businessName,
          amount: numericAmount,
          currency: 'USD',
          method,
          referenceNumber: refNumber.trim(),
          notes: notes.trim(),
          status: 'CONFIRMED',
          recordedAt: new Date().toISOString(),
        };

        setSubscriptions((prev) =>
          prev.map((s) =>
            s.id === sub.id
              ? {
                  ...s,
                  status: 'ACTIVE',
                  payments: [newPayment, ...s.payments],
                }
              : s,
          ),
        );
      } else {
        await api.recordPayment(
          sub.id,
          {
            amount: numericAmount,
            currency: sub.currency || 'USD',
            method,
            referenceNumber: refNumber.trim(),
            notes: notes.trim(),
            recordedAt: new Date().toISOString(),
          },
          sub.businessId,
        );
        await loadSubscriptions();
      }

      setIsPaymentModalOpen(false);
      setRefNumber('');
      setNotes('');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not record payment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyPayment = async (payment: PaymentRecord, decision: 'APPROVED' | 'REJECTED') => {
    if (verifyingPaymentId) return;
    setActionError('');
    setVerifyingPaymentId(payment.id);
    try {
      if (demoMode) {
        setSubscriptions((prev) =>
          prev.map((sub) =>
            sub.id === payment.subscriptionId
              ? {
                  ...sub,
                  status: decision === 'APPROVED' ? 'ACTIVE' : sub.status,
                  payments: sub.payments.map((p) =>
                    p.id === payment.id
                      ? { ...p, status: decision === 'APPROVED' ? 'CONFIRMED' : 'REJECTED' }
                      : p,
                  ),
                }
              : sub,
          ),
        );
      } else {
        await api.verifyPayment(payment.id, decision);
        await loadSubscriptions();
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update payment status.');
    } finally {
      setVerifyingPaymentId(null);
    }
  };

  const handleCycleChange = async (
    sub: Subscription,
    billingCycle: Subscription['billingCycle'],
  ) => {
    setActionError('');
    try {
      await api.updateSubscriptionPlan(
        {
          billingCycle,
          status: billingCycle === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
        },
        sub.businessId,
      );
      await loadSubscriptions();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update billing cycle.');
    }
  };

  const handleToggleBlock = async (sub: Subscription) => {
    const isCurrentlyBlocked = sub.status === 'PAUSED' || sub.status === 'CANCELLED';
    setActionError('');
    try {
      await Promise.all([
        api.updateSubscriptionPlan(
          { status: isCurrentlyBlocked ? 'ACTIVE' : 'PAUSED' },
          sub.businessId,
        ),
        api.setBusinessActive(sub.businessId, isCurrentlyBlocked),
      ]);
      await loadSubscriptions();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update business block status.');
    }
  };

  const getPlanBadge = (plan: PlanTier) => {
    switch (plan) {
      case 'FREE':
        return <Badge variant="outline">Free</Badge>;
      case 'STARTER':
        return <Badge variant="secondary">Starter</Badge>;
      case 'GROWTH':
        return <Badge variant="emerald">Growth</Badge>;
      case 'PRO':
        return <Badge variant="blue">Pro</Badge>;
      case 'ENTERPRISE':
        return <Badge variant="blue">Enterprise</Badge>;
    }
  };

  const getSubscriptionStatusBadge = (status: Subscription['status']) => {
    switch (status) {
      case 'ACTIVE':
        return <Badge variant="emerald" size="sm">Active</Badge>;
      case 'TRIAL':
        return <Badge variant="blue" size="sm">Trial</Badge>;
      case 'PAST_DUE':
        return <Badge variant="destructive" size="sm">Past Due</Badge>;
      case 'PAUSED':
        return <Badge variant="warning" size="sm">Paused</Badge>;
      case 'CANCELLED':
        return <Badge variant="outline" size="sm">Cancelled</Badge>;
      case 'EXPIRED':
        return <Badge variant="destructive" size="sm">Expired</Badge>;
    }
  };

  const getPaymentStatusBadge = (status: PaymentRecord['status']) => {
    switch (status) {
      case 'CONFIRMED':
        return (
          <Badge variant="emerald" size="sm">
            <CheckCircle2 className="w-3 h-3 mr-1" /> Approved
          </Badge>
        );
      case 'REJECTED':
        return (
          <Badge variant="destructive" size="sm">
            <XCircle className="w-3 h-3 mr-1" /> Rejected
          </Badge>
        );
      default:
        return (
          <Badge variant="warning" size="sm">
            <Clock className="w-3 h-3 mr-1" /> Pending
          </Badge>
        );
    }
  };

  return (
    <ErrorBoundary fallbackTitle="Subscriptions Error" fallbackMessage="Could not load subscription retainers or ledger. Click retry to reload.">
      <div className="space-y-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2">
              <CreditCard className="w-7 h-7 text-emerald-400" />
              Subscriptions &amp; Client Billing
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Track agency monthly recurring revenue, tier limits, and offline/bank/UPI payment receipts.
            </p>
          </div>

          {canRecordPayments && (
            <Button
              onClick={() => setIsPaymentModalOpen(true)}
              disabled={subscriptions.length === 0}
              variant="primary"
              className="shadow-lg shadow-emerald-950/50"
            >
              <PlusCircle className="w-4 h-4 mr-2" />
              Record Manual Payment
            </Button>
          )}
        </div>

        {actionError && (
          <Alert variant="destructive" title="Billing request failed">
            {actionError}
          </Alert>
        )}

        {/* Revenue Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Monthly Recurring (MRR)
              </span>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400 border border-emerald-500/20">
                <DollarSign className="w-4 h-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {isLoading ? <Skeleton className="h-8 w-28" /> : formatCurrency(totalMrr)}
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-400 mt-2">
                <span>Sum of active monthly retainers</span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Active Retainers
              </span>
              <div className="w-8 h-8 rounded-lg bg-sky-500/10 flex items-center justify-center text-sky-400 border border-sky-500/20">
                <Building2 className="w-4 h-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {isLoading ? <Skeleton className="inline-block h-8 w-24 align-middle" /> : <>{activeSubsCount}<span className="text-sm font-normal text-slate-400 ml-1.5">/ {filteredSubscriptions.length} total</span></>}
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-400 mt-2">
                <span>Active tenant subscriptions</span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Recorded Payments
              </span>
              <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center text-teal-400 border border-teal-500/20">
                <Receipt className="w-4 h-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl sm:text-3xl font-bold text-emerald-400 tracking-tight">
                {isLoading ? <Skeleton className="h-8 w-12" /> : allPayments.length}
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-400 mt-2">
                <span>Cash, Bank, Stripe &amp; UPI</span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Overdue Accounts
              </span>
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                  overdueCount > 0
                    ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div
                className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                  overdueCount > 0 ? 'text-rose-400' : 'text-slate-300'
                }`}
              >
                {isLoading ? <Skeleton className="h-8 w-12" /> : overdueCount}
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-400 mt-2">
                {isLoading ? <Skeleton className="h-3 w-36" /> : overdueCount > 0 ? (
                  <span className="text-rose-400 font-medium">Requires payment verification</span>
                ) : (
                  <span>Zero overdue accounts</span>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Subscription Tenants Table */}
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base">Client Retainer Subscriptions</CardTitle>
            <CardDescription>
              Tier assignments, quota limits, and upcoming renewals.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div aria-busy="true" aria-label="Loading subscriptions" className="space-y-3 py-2">{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-10 w-full" />)}</div>
            ) : filteredSubscriptions.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400">No subscriptions found for the selected scope.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Client Business</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Billing Cycle</TableHead>
                    <TableHead>Monthly Fee</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Monthly Conversations</TableHead>
                    <TableHead>Next Renewal</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSubscriptions.map((sub) => {
                    const percentUsed = sub.conversationsLimit > 0 && sub.conversationsUsed !== null
                      ? Math.round((sub.conversationsUsed / sub.conversationsLimit) * 100)
                      : 0;

                    return (
                      <TableRow key={sub.id}>
                        <TableCell className="font-semibold text-white">
                          {sub.businessName}
                        </TableCell>
                        <TableCell>{getPlanBadge(sub.plan)}</TableCell>
                        <TableCell>
                          {canVerifyPayments ? (
                            <Select
                              value={sub.billingCycle}
                              onChange={(e) =>
                                void handleCycleChange(
                                  sub,
                                  e.target.value as Subscription['billingCycle'],
                                )
                              }
                              className="h-8 text-xs w-36"
                            >
                              <option value="TRIAL">1-Month Free Trial</option>
                              <option value="MONTHLY">Monthly (30d)</option>
                              <option value="QUARTERLY">Quarterly (3m)</option>
                              <option value="HALF_YEARLY">6 Months (180d)</option>
                              <option value="YEARLY">Yearly (365d)</option>
                            </Select>
                          ) : (
                            <Badge variant="outline" size="sm">
                              {sub.billingCycle === 'TRIAL'
                                ? '1M Free Trial'
                                : sub.billingCycle === 'HALF_YEARLY'
                                  ? '6 Months'
                                  : sub.billingCycle}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="font-medium text-emerald-400">
                          {formatCurrency(sub.monthlyFee)} / mo
                        </TableCell>
                        <TableCell>{getSubscriptionStatusBadge(sub.status)}</TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1 w-36">
                            <div className="flex justify-between text-[11px] text-slate-400">
                              <span>{sub.conversationsUsed === null ? 'Usage unavailable' : sub.conversationsUsed.toLocaleString()}</span>
                              <span>{sub.conversationsLimit > 0 ? sub.conversationsLimit.toLocaleString() : 'Unlimited'}</span>
                            </div>
                            <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                              {sub.conversationsUsed !== null && (
                                <div
                                  className={`h-full rounded-full ${
                                    percentUsed > 80 ? 'bg-amber-400' : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, percentUsed))}%` }}
                                />
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-slate-300">
                          {new Date(sub.nextRenewalDate).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            {canVerifyPayments && (
                              <Button
                                onClick={() => void handleToggleBlock(sub)}
                                variant={
                                  sub.status === 'PAUSED' || sub.status === 'CANCELLED'
                                    ? 'emerald'
                                    : 'destructive'
                                }
                                size="sm"
                                className="h-8 text-xs"
                              >
                                {sub.status === 'PAUSED' || sub.status === 'CANCELLED'
                                  ? 'Unblock'
                                  : 'Block'}
                              </Button>
                            )}
                            {canRecordPayments ? (
                              <Button
                                onClick={() => {
                                  setSelectedSubId(sub.id);
                                  setAmount(sub.monthlyFee.toString());
                                  setIsPaymentModalOpen(true);
                                }}
                                variant="secondary"
                                size="sm"
                                className="h-8 text-xs"
                              >
                                Record Pay
                              </Button>
                            ) : (
                              <span className="text-xs text-slate-500">Read only</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Manual Payment Log */}
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-400" />
              Recent Payment Receipts
            </CardTitle>
            <CardDescription>
              Audit log of manual cash, bank transfers, UPI transactions, and Stripe records.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div aria-busy="true" aria-label="Loading payment records" className="space-y-3 py-2">{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-10 w-full" />)}</div>
            ) : allPayments.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400">No payment records logged yet.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Business</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Reference / Notes</TableHead>
                    <TableHead className="text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {allPayments.map((pay) => (
                    <TableRow key={pay.id}>
                      <TableCell className="text-xs text-slate-400">
                        {new Date(pay.recordedAt).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </TableCell>
                      <TableCell className="font-semibold text-white">
                        {pay.businessName}
                      </TableCell>
                      <TableCell className="font-bold text-emerald-400">
                        {formatCurrency(pay.amount)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" size="sm">
                          {pay.method.replace('_', ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-slate-300 max-w-[260px] truncate">
                        {pay.referenceNumber || pay.notes || '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {getPaymentStatusBadge(pay.status)}
                          {canVerifyPayments && pay.status === 'PENDING' && (
                            <>
                              <Button
                                variant="emerald"
                                size="sm"
                                className="h-7 text-[11px] px-2"
                                disabled={verifyingPaymentId === pay.id}
                                onClick={() => void handleVerifyPayment(pay, 'APPROVED')}
                              >
                                Approve
                              </Button>
                              <Button
                                variant="destructive"
                                size="sm"
                                className="h-7 text-[11px] px-2"
                                disabled={verifyingPaymentId === pay.id}
                                onClick={() => void handleVerifyPayment(pay, 'REJECTED')}
                              >
                                Reject
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Record Manual Payment Modal */}
        <Dialog open={isPaymentModalOpen} onOpenChange={setIsPaymentModalOpen}>
          <DialogContent onClose={() => setIsPaymentModalOpen(false)}>
            <form onSubmit={(e) => void handleRecordPayment(e)}>
              <DialogHeader>
                <DialogTitle>Record Manual Payment</DialogTitle>
                <DialogDescription>
                  Log an offline payment (Cash, Bank Wire, Check, or UPI) to refresh a client&#39;s retainer.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2 text-sm">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Select Subscription / Client *
                  </label>
                  <Select
                    value={selectedSubId}
                    onChange={(e) => {
                      setSelectedSubId(e.target.value);
                      const found = subscriptions.find((s) => s.id === e.target.value);
                      if (found) setAmount(found.monthlyFee.toString());
                    }}
                  >
                    {subscriptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.businessName} ({s.plan} - ${s.monthlyFee}/mo)
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Amount Received (USD) *
                    </label>
                    <Input
                      required
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Payment Method *
                    </label>
                    <Select
                      value={method}
                      onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                    >
                      <option value="BANK_TRANSFER">Bank Wire / ACH</option>
                      <option value="CASH">Cash in Person</option>
                      <option value="UPI">UPI / Instant Mobile</option>
                      <option value="STRIPE">Stripe Card</option>
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Reference / Transaction / Receipt # *
                  </label>
                  <Input
                    required
                    placeholder="e.g. WIRE-BOA-89218 or RCPT-CASH-102"
                    value={refNumber}
                    onChange={(e) => setRefNumber(e.target.value)}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Audit Notes / Remarks
                  </label>
                  <Textarea
                    placeholder="e.g. Paid in cash at weekly sync. Verified by owner."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsPaymentModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving…' : 'Confirm & Log Receipt'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </ErrorBoundary>
  );
}
