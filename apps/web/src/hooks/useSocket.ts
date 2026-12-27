'use client';

import { useRealtime } from './useRealtime';

/**
 * Socket.IO client hook for real-time tenant rooms, live chat streams,
 * human takeover notifications, and typing indicators.
 */
export const useSocket = useRealtime;
export default useSocket;
