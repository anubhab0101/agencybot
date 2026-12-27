'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bot, LockKeyhole } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';

export default function LoginPage() {
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      await api.login(email.trim(), password);
      window.location.replace('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the AgencyBot API. Try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#090d16] px-4 py-12 text-slate-100 flex items-center justify-center">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-950/80 p-7 shadow-2xl shadow-black/30">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400">
            <Bot className="h-6 w-6 text-slate-950" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">AgencyBot</h1>
            <p className="text-sm text-slate-400">Sign in to your workspace</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-300">
              Email address
            </label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-300">
              Password
            </label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" className="w-full justify-center" disabled={isSubmitting}>
            <LockKeyhole className="mr-2 h-4 w-4" aria-hidden="true" />
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-400">
          New to AgencyBot?{' '}
          <Link href="/register" className="font-medium text-emerald-300 hover:text-emerald-200">
            Create an account
          </Link>
        </p>
      </section>
    </main>
  );
}
