'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Building2,
  ChevronDown,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Radio,
  Search,
  ExternalLink,
  ShieldCheck,
  Menu,
} from 'lucide-react';
import { useAgencyStore } from '@/lib/store';
import { api } from '@/lib/api';
import { readSession } from '@/lib/session';
import { Avatar } from '@/ui/Avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/DropdownMenu';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';

export function Header({ onMenuClick }: { onMenuClick?: () => void }) {
  const [session, setSession] = React.useState(() => readSession());
  React.useEffect(() => {
    const update = () => setSession(readSession());
    window.addEventListener('agencybot:session-changed', update);
    return () => window.removeEventListener('agencybot:session-changed', update);
  }, []);

  const {
    businesses,
    selectedBusinessId,
    setSelectedBusinessId,
    isSocketConnected,
    notifications,
    unreadNotificationCount,
    markNotificationAsRead,
    conversations,
  } = useAgencyStore();

  const selectedBusiness = businesses.find((b) => b.id === selectedBusinessId);
  const pendingTakeovers = conversations.filter((c) => c.status === 'HUMAN_TAKEOVER').length;

  return (
    <header className="h-16 border-b border-slate-800 bg-slate-950/80 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20">
      {/* Left: Mobile menu toggle + Business Switcher */}
      <div className="flex items-center gap-3">
        {onMenuClick && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onMenuClick}
            aria-label="Open navigation menu"
            className="md:hidden text-slate-400 hover:text-white"
          >
            <Menu className="w-5 h-5" />
          </Button>
        )}

        {/* Business Switcher Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 hover:bg-slate-800 transition-colors">
            <Building2 className="w-4 h-4 text-emerald-400" />
            <div className="flex flex-col text-left">
              <span className="text-xs text-slate-400 leading-tight">Active Client</span>
              <span className="text-sm font-semibold text-white max-w-[140px] sm:max-w-[200px] truncate">
                {selectedBusiness ? selectedBusiness.name : 'All Businesses'}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-1" />
          </DropdownMenuTrigger>

          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel>Switch Business Tenant</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => setSelectedBusinessId('ALL')}
              className={selectedBusinessId === 'ALL' ? 'bg-emerald-500/15 text-emerald-400 font-semibold' : ''}
            >
              <div className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>All Businesses (Overview)</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />

            {businesses.map((biz) => (
              <DropdownMenuItem
                key={biz.id}
                onClick={() => setSelectedBusinessId(biz.id)}
                className={selectedBusinessId === biz.id ? 'bg-emerald-500/15 text-emerald-400 font-semibold' : ''}
              >
                <div className="flex flex-col flex-1 truncate">
                  <span className="truncate">{biz.name}</span>
                  <span className="text-[11px] text-slate-400">{biz.industry}</span>
                </div>
                {biz.status === 'ACTIVE' ? (
                  <Badge variant="emerald" size="sm" className="ml-auto text-[10px]">
                    Active
                  </Badge>
                ) : (
                  <Badge variant="warning" size="sm" className="ml-auto text-[10px]">
                    Paused
                  </Badge>
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Urgent Human Takeover Alert Banner */}
        {pendingTakeovers > 0 && (
          <Link
            href="/conversations?status=HUMAN_TAKEOVER"
            className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25 transition-colors text-xs font-semibold animate-pulse-subtle"
          >
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{pendingTakeovers} urgent human takeover{pendingTakeovers > 1 ? 's' : ''}</span>
          </Link>
        )}
      </div>

      {/* Right: Socket Status + Notifications + Admin Profile */}
      <div className="flex items-center gap-3">
        {/* Real-time connection badge */}
        <div
          title={isSocketConnected ? 'Real-time WebSocket connected' : 'WebSocket reconnecting...'}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-800 bg-slate-900/80 text-[11px] font-medium"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isSocketConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
            }`}
          />
          <span className="text-slate-300 hidden sm:inline">
            {isSocketConnected ? 'Live Realtime' : 'Reconnecting'}
          </span>
        </div>

        {/* Notifications Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Notifications"
            title="Notifications"
            className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <Bell className="w-5 h-5" />
            {unreadNotificationCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-slate-950">
                {unreadNotificationCount}
              </span>
            )}
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-80 sm:w-96 p-2">
            <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-800 mb-2">
              <span className="text-xs font-semibold text-white uppercase tracking-wider">
                Live Alerts & Activity
              </span>
              <span className="text-[11px] text-slate-400">
                {notifications.length} updates
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1">
              {notifications.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-500">
                  No notifications yet.
                </div>
              ) : (
                notifications.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => markNotificationAsRead(item.id)}
                    className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      item.read
                        ? 'border-transparent bg-slate-900/40 text-slate-400'
                        : 'border-slate-800 bg-slate-800/60 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                        {item.title}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-300">{item.message}</p>
                    {item.linkUrl && (
                      <Link
                        href={item.linkUrl}
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 font-medium mt-1.5"
                      >
                        Open chat <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                ))
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* User Profile Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-2 p-1 rounded-lg hover:bg-slate-800/80 transition-colors">
            <Avatar
              fallback="AA"
              size="sm"
              online={true}
            />
            <div className="hidden md:flex flex-col text-left">
              <span className="text-xs font-semibold text-white">{session?.user.name || session?.user.email || 'Account'}</span>
              <span className="text-[10px] text-emerald-400 font-medium">{session?.user.role || 'Signed in'}</span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden md:block" />
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Account</DropdownMenuLabel>
            <div className="px-3 py-1.5 text-xs text-slate-400">
              {session?.user.email || 'Not signed in'}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem>
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Agency Security & Roles</span>
            </DropdownMenuItem>
            <DropdownMenuItem>
              <Radio className="w-4 h-4 text-sky-400" />
              <span>API Gateway Health</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-rose-400 hover:text-rose-300"
              onClick={() => {
                void api.logout().finally(() => window.location.replace('/login'));
              }}
            >
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
