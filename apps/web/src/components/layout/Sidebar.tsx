'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Building2,
  MessageSquare,
  BookOpen,
  CreditCard,
  Radio,
  TrendingUp,
  Settings,
  Bot,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAgencyStore } from '@/lib/store';

const navItems = [
  {
    name: 'Overview',
    href: '/',
    icon: LayoutDashboard,
  },
  {
    name: 'Businesses',
    href: '/businesses',
    icon: Building2,
  },
  {
    name: 'Live Chat',
    href: '/conversations',
    icon: MessageSquare,
    badgeKey: 'takeovers',
  },
  {
    name: 'Knowledge Base',
    href: '/knowledge',
    icon: BookOpen,
  },
  {
    name: 'Growth & Auto',
    href: '/growth',
    icon: TrendingUp,
  },
  {
    name: 'Subscriptions',
    href: '/subscriptions',
    icon: CreditCard,
  },
  {
    name: 'Channels',
    href: '/channels',
    icon: Radio,
  },
  {
    name: 'Settings',
    href: '/settings',
    icon: Settings,
  },
];

export function Sidebar({ className }: { className?: string }) {
  const pathname = usePathname();
  const conversations = useAgencyStore((s) => s.conversations);

  const pendingTakeovers = conversations.filter((c) => c.status === 'HUMAN_TAKEOVER').length;

  return (
    <aside
      className={cn(
        'w-64 shrink-0 border-r border-slate-800 bg-slate-950/95 flex flex-col justify-between select-none z-30 transition-all',
        className
      )}
    >
      <div>
        {/* Brand Header */}
        <div className="h-16 flex items-center px-6 border-b border-slate-800 gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-950">
            <Bot className="w-5 h-5 text-slate-950" />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5 font-bold text-white tracking-wide text-base">
              BisbBot
              <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                Admin
              </span>
            </div>
            <span className="text-[11px] text-slate-400 font-medium">Multi-Tenant AI Hub</span>
          </div>
        </div>

        {/* Navigation list */}
        <nav className="p-3 space-y-1">
          <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Platform Management
          </div>

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-all group',
                  isActive
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
                )}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      'w-4 h-4 transition-transform group-hover:scale-110',
                      isActive ? 'text-emerald-400' : 'text-slate-400 group-hover:text-slate-200'
                    )}
                  />
                  <span>{item.name}</span>
                </div>

                {item.badgeKey === 'takeovers' && pendingTakeovers > 0 && (
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/40 animate-pulse">
                    <AlertTriangle className="w-3 h-3" />
                    {pendingTakeovers}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer system status */}
      <div className="p-4 border-t border-slate-800 bg-slate-950/60">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
            <span className="font-medium">AI Provider</span>
            <span className="text-slate-400">NVIDIA NIM</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Model selection and credentials are managed by the API.
          </p>
        </div>
      </div>
    </aside>
  );
}
