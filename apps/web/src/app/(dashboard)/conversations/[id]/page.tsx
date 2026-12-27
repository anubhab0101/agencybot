'use client';

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import LiveConversationsPage from '../page';

export default function ConversationDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();

  React.useEffect(() => {
    if (id) {
      router.replace(`/conversations?id=${id}`);
    }
  }, [id, router]);

  return <LiveConversationsPage />;
}
