import { PageHeaderSkeleton, Skeleton } from '@/ui/Skeleton';

export default function SubscriptionsLoading() {
  return (
    <div aria-busy="true" aria-label="Loading subscriptions and billing" className="mx-auto max-w-7xl space-y-6">
      <PageHeaderSkeleton action />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => <div key={item} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4"><Skeleton className="h-3 w-32" /><Skeleton className="h-8 w-24" /><Skeleton className="h-3 w-40 bg-slate-900" /></div>)}
      </div>
      {[0, 1].map((section) => <div key={section} className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5"><Skeleton className="h-5 w-52" />{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-10 w-full" />)}</div>)}
    </div>
  );
}
