import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?:
    | 'default'
    | 'secondary'
    | 'destructive'
    | 'outline'
    | 'emerald'
    | 'whatsapp'
    | 'instagram'
    | 'warning'
    | 'blue';
  size?: 'sm' | 'md';
}

export function Badge({ className, variant = 'default', size = 'sm', ...props }: BadgeProps) {
  const variants = {
    default: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    secondary: 'bg-slate-800 text-slate-300 border-slate-700',
    destructive: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    outline: 'border-slate-700 text-slate-400 bg-transparent',
    emerald: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    whatsapp: 'bg-emerald-950/60 text-[#25D366] border-[#25D366]/40',
    instagram: 'bg-pink-950/60 text-[#E1306C] border-[#E1306C]/40',
    warning: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    blue: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  };

  const sizes = {
    sm: 'text-[11px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
  };

  return (
    <div
      className={cn(
        'inline-flex items-center font-medium rounded-full border transition-colors select-none',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}
