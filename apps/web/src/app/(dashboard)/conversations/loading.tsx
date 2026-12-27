import { ConversationWorkspaceSkeleton } from '@/ui/Skeleton';

export default function ConversationsLoading() {
  return (
    <div aria-busy="true" aria-label="Loading conversations">
      <ConversationWorkspaceSkeleton />
    </div>
  );
}
