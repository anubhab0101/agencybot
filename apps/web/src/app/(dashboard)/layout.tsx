'use client';

import * as React from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { AuthGate } from '@/components/layout/AuthGate';
import { DashboardDataBridge } from '@/components/layout/DashboardDataBridge';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  return (
    <AuthGate>
    <DashboardDataBridge>
    <div className="flex h-screen w-screen overflow-hidden bg-[#090d16]">
      {/* Desktop Sidebar */}
      <Sidebar className="hidden md:flex" />

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 flex h-full">
            <Sidebar />
          </div>
        </div>
      )}

      {/* Main Body */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        <Header onMenuClick={() => setMobileMenuOpen((prev) => !prev)} />
        <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-[#090d16] via-[#0d1322] to-[#090d16] p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
    </DashboardDataBridge>
    </AuthGate>
  );
}
