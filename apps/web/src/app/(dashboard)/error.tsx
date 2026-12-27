'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertOctagon, RefreshCw, LayoutDashboard, MessageSquare } from 'lucide-react';
import { Button } from '@/ui/Button';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error('Dashboard Route Error caught by Next.js error boundary:', error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900/80 backdrop-blur-md p-6 sm:p-8 text-center space-y-5 shadow-2xl shadow-rose-950/20">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400 shadow-inner">
          <AlertOctagon className="w-7 h-7" />
        </div>

        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            Dashboard View Error
          </h2>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            We encountered an unexpected error while loading this dashboard segment.
            Your session, tenant settings, and message queues remain safe.
          </p>
          {error?.message && (
            <div className="mt-3 p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-rose-300/90 text-left truncate">
              {error.message}
            </div>
          )}
          {error?.digest && (
            <span className="text-[10px] text-slate-500 font-mono mt-1 block">
              Error Digest: {error.digest}
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
          <Button
            onClick={() => reset()}
            variant="primary"
            size="sm"
            className="w-full sm:w-auto shadow-md"
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Try Again
          </Button>

          <Link href="/" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" className="w-full">
              <LayoutDashboard className="w-4 h-4 mr-2" />
              Overview
            </Button>
          </Link>

          <Link href="/conversations" className="w-full sm:w-auto">
            <Button variant="secondary" size="sm" className="w-full">
              <MessageSquare className="w-4 h-4 mr-2" />
              Live Chat
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
