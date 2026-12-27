import { BusinessDetailSkeleton } from '@/ui/Skeleton';

export default function BusinessDetailLoading() {
  return (
    <div aria-busy="true" aria-label="Loading business settings">
      <BusinessDetailSkeleton />
    </div>
  );
}
