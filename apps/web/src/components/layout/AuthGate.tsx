'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import { clearSession, readSession } from '@/lib/session';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    if (!readSession()) {
      window.location.replace(`/login?next=${encodeURIComponent(pathname || '/')}`);
      return;
    }

    api.getMe()
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch(() => {
        clearSession();
        if (!cancelled) {
          window.location.replace(`/login?next=${encodeURIComponent(pathname || '/')}`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (!ready) {
    return (
      <main className="min-h-screen bg-[#090d16] flex items-center justify-center text-sm text-slate-400">
        Checking your session…
      </main>
    );
  }

  return <>{children}</>;
}
