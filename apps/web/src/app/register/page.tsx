'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bot, LockKeyhole, UserPlus } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';

export default function RegisterPage() {
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [businessName, setBusinessName] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      await api.register({
        name: name.trim(),
        email: email.trim(),
        password,
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(businessName.trim() ? { businessName: businessName.trim() } : {}),
      });
      window.location.replace('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the AgencyBot API. Try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#090d16] px-4 py-10 text-slate-100 flex items-center justify-center">
      <section className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-950/80 p-6 sm:p-8 shadow-2xl shadow-black/30">
        <div className="mb-7 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400">
            <Bot className="h-6 w-6 text-slate-950" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Create your workspace</h1>
            <p className="text-sm text-slate-400">Your account starts with a 14-day trial.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="register-name" className="mb-1.5 block text-sm font-medium text-slate-300">Your name</label>
            <Input id="register-name" autoComplete="name" required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div>
            <label htmlFor="register-email" className="mb-1.5 block text-sm font-medium text-slate-300">Email address</label>
            <Input id="register-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="register-phone" className="mb-1.5 block text-sm font-medium text-slate-300">Phone <span className="text-slate-500">(optional)</span></label>
              <Input id="register-phone" type="tel" autoComplete="tel" maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} />
            </div>
            <div>
              <label htmlFor="register-business" className="mb-1.5 block text-sm font-medium text-slate-300">Business name <span className="text-slate-500">(optional)</span></label>
              <Input id="register-business" autoComplete="organization" maxLength={160} value={businessName} onChange={(event) => setBusinessName(event.target.value)} />
            </div>
          </div>
          <div>
            <label htmlFor="register-password" className="mb-1.5 block text-sm font-medium text-slate-300">Password</label>
            <Input id="register-password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
            <p className="mt-1 text-xs text-slate-500">Use at least 8 characters.</p>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" className="w-full justify-center" disabled={isSubmitting}>
            {isSubmitting ? <LockKeyhole className="mr-2 h-4 w-4" aria-hidden="true" /> : <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />}
            {isSubmitting ? 'Creating workspace…' : 'Create account'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-400">
          Already have an account?{' '}
          <Link href="/login" className="font-medium text-emerald-300 hover:text-emerald-200">Sign in</Link>
        </p>
      </section>
    </main>
  );
}
