import { CardGridSkeleton, PageHeaderSkeleton, Skeleton } from '@/ui/Skeleton';

export default function KnowledgeLoading() {
  return (
    <div aria-busy="true" aria-label="Loading knowledge entries" className="mx-auto max-w-7xl space-y-6">
      <PageHeaderSkeleton action />
      <div className="flex flex-col justify-between gap-3 sm:flex-row"><Skeleton className="h-9 w-full max-w-md" /><Skeleton className="h-8 w-72" /></div>
      <CardGridSkeleton count={6} className="lg:grid-cols-3" />
    </div>
  );
}
