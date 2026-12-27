import { CardGridSkeleton, PageHeaderSkeleton } from '@/ui/Skeleton';

export default function BusinessesLoading() {
  return (
    <div aria-busy="true" aria-label="Loading businesses" className="mx-auto max-w-7xl space-y-6">
      <PageHeaderSkeleton action />
      <div className="h-8 w-64 rounded bg-slate-900" aria-hidden="true" />
      <CardGridSkeleton count={4} />
    </div>
  );
}
