'use client';

import * as React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090d16] text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900/90 p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-white">Application Exception</h1>
          <p className="text-xs text-slate-400">
            A critical application error occurred. Click below to reload the platform.
          </p>
          {error?.message && (
            <p className="p-2 rounded bg-slate-950 font-mono text-[11px] text-rose-300">
              {error.message}
            </p>
          )}
          <button
            onClick={() => reset()}
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Reload AgencyBot
          </button>
        </div>
      </body>
    </html>
  );
}
