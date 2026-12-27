import * as React from 'react';
import { cn } from '@/lib/utils';

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  src?: string;
  alt?: string;
  fallback?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  channelBadge?: 'WHATSAPP' | 'INSTAGRAM';
  online?: boolean;
}

export function Avatar({
  src,
  alt = 'Avatar',
  fallback = 'U',
  size = 'md',
  channelBadge,
  online,
  className,
  ...props
}: AvatarProps) {
  const [hasError, setHasError] = React.useState(false);

  const sizeStyles = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-12 h-12 text-base',
    xl: 'w-16 h-16 text-lg',
  };

  const getInitials = (text: string) => {
    return text
      .split(' ')
      .map((part) => part[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  return (
    <div className={cn('relative inline-block shrink-0', className)} {...props}>
      <div
        className={cn(
          'relative flex items-center justify-center rounded-full overflow-hidden bg-slate-800 border border-slate-700/80 font-semibold text-slate-200 select-none shadow-sm',
          sizeStyles[size]
        )}
      >
        {src && !hasError ? (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            onError={() => setHasError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{getInitials(fallback)}</span>
        )}
      </div>

      {online !== undefined && (
        <span
          className={cn(
            'absolute bottom-0 right-0 block rounded-full ring-2 ring-slate-900',
            size === 'sm' ? 'w-2 h-2' : 'w-2.5 h-2.5',
            online ? 'bg-emerald-500' : 'bg-slate-500'
          )}
        />
      )}

      {channelBadge && (
        <span
          className={cn(
            'absolute -bottom-1 -right-1 flex items-center justify-center rounded-full p-0.5 text-white ring-2 ring-slate-900 shadow-sm',
            channelBadge === 'WHATSAPP' ? 'bg-[#25D366]' : 'bg-[#E1306C]',
            size === 'sm' ? 'w-3.5 h-3.5 text-[8px]' : 'w-4 h-4 text-[10px]'
          )}
        >
          {channelBadge === 'WHATSAPP' ? 'W' : 'I'}
        </span>
      )}
    </div>
  );
}
