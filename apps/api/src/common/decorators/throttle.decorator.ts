import { SetMetadata } from '@nestjs/common';

export interface ThrottleOptions {
  limit: number;
  ttl: number; // in seconds
}

export const THROTTLE_KEY = 'rate_limit_throttle';
export const SKIP_THROTTLE_KEY = 'rate_limit_skip_throttle';

export const Throttle = (options: ThrottleOptions) => SetMetadata(THROTTLE_KEY, options);
export const SkipThrottle = () => SetMetadata(SKIP_THROTTLE_KEY, true);
