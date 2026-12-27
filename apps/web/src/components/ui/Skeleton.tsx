import * as React from 'react';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn('rounded bg-slate-800/80', className)} {...props} />;
}

export function PageHeaderSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className="flex flex-col gap-4 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between" aria-hidden="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full bg-slate-900" />
      </div>
      {action && <Skeleton className="h-9 w-36" />}
    </div>
  );
}

export function CardGridSkeleton({ count = 4, className = '' }: { count?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn('grid grid-cols-1 gap-5 md:grid-cols-2', className)}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <Skeleton className="h-3 w-32 bg-slate-900" />
          <Skeleton className="h-16 w-full bg-slate-950/60" />
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((item) => <Skeleton key={item} className="h-10" />)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ConversationWorkspaceSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-[calc(100vh-6.5rem)] overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/80">
      <div className="w-full shrink-0 border-r border-slate-800 bg-slate-950 md:w-80 lg:w-96">
        <div className="space-y-3 border-b border-slate-800 p-4">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-6 w-48 rounded-full" />
          <Skeleton className="h-6 w-40 rounded-full" />
        </div>
        {[0, 1, 2, 3, 4].map((item) => (
          <div key={item} className="flex gap-3 border-b border-slate-800/60 p-4">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-3 w-24 bg-slate-900" />
              <Skeleton className="h-3 w-full bg-slate-900" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden min-w-0 flex-1 flex-col md:flex">
        <div className="flex h-16 items-center gap-3 border-b border-slate-800 px-5">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="space-y-2"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-48 bg-slate-900" /></div>
        </div>
        <div className="flex-1 space-y-5 p-6">
          <Skeleton className="h-14 w-2/3 rounded-2xl" />
          <Skeleton className="ml-auto h-16 w-1/2 rounded-2xl" />
          <Skeleton className="h-12 w-1/2 rounded-2xl" />
        </div>
        <Skeleton className="m-4 h-10" />
      </div>
    </div>
  );
}

export function BusinessDetailSkeleton() {
  return (
    <div aria-hidden="true" className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3"><Skeleton className="h-10 w-10" /><div className="space-y-2"><Skeleton className="h-7 w-52" /><Skeleton className="h-3 w-40 bg-slate-900" /></div></div>
        <Skeleton className="h-9 w-40" />
      </div>
      <div className="flex gap-2"><Skeleton className="h-9 w-36" /><Skeleton className="h-9 w-36" /><Skeleton className="h-9 w-32" /><Skeleton className="h-9 w-28" /></div>
      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5 md:col-span-2"><Skeleton className="h-5 w-48" />{[0, 1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-10 w-full" />)}</div>
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5"><Skeleton className="h-5 w-36" />{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-10 w-full" />)}</div>
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
