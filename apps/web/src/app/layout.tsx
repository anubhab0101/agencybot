import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'AgencyBot Admin | Multi-Tenant AI Agent Platform',
  description: 'Manage WhatsApp and Instagram AI customer agents, live human takeovers, and knowledge bases for multiple client businesses.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090d16] text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-300">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
