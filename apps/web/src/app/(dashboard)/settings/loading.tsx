import { PageHeaderSkeleton, Skeleton } from '@/ui/Skeleton';

export default function SettingsLoading() {
  return (
    <div aria-busy="true" aria-label="Loading settings" className="mx-auto max-w-5xl space-y-6">
      <PageHeaderSkeleton />

      <div className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="space-y-2">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-4 w-3/4 bg-slate-900" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="space-y-2 rounded-lg border border-slate-800 p-3">
              <Skeleton className="h-3 w-32 bg-slate-900" />
              <Skeleton className="h-4 w-full" />
            </div>
          ))}
        </div>
        <div className="flex justify-end"><Skeleton className="h-9 w-44" /></div>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="space-y-2"><Skeleton className="h-5 w-64" /><Skeleton className="h-4 w-3/4 bg-slate-900" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1].map((item) => <Skeleton key={item} className="h-20 w-full rounded-lg" />)}
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="space-y-2"><Skeleton className="h-5 w-56" /><Skeleton className="h-4 w-2/3 bg-slate-900" /></div>
        <Skeleton className="h-16 w-full rounded-lg" />
      </div>
    </div>
  );
}
