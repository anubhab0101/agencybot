import { CardGridSkeleton, PageHeaderSkeleton } from '@/ui/Skeleton';

export default function ChannelsLoading() {
  return (
    <div aria-busy="true" aria-label="Loading channels" className="mx-auto max-w-7xl space-y-6">
      <PageHeaderSkeleton />
      <CardGridSkeleton count={3} />
      <div className="space-y-4"><div className="h-5 w-64 rounded bg-slate-800" /><CardGridSkeleton count={4} /></div>
      <div className="space-y-4"><div className="h-5 w-56 rounded bg-slate-800" /><CardGridSkeleton count={4} /></div>
    </div>
  );
}
