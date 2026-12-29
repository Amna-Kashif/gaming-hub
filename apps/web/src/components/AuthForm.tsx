'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { loginSchema, registerSchema } from '@playverse/validation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Logo } from './brand';
import { Button, ErrorNote, Field, PageLoader } from './ui';

function GoogleButton({ onCredential }: { onCredential: (idToken: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  useEffect(() => {
    api<{ googleClientId: string | null }>('/auth/config', { token: null }).then((c) => setClientId(c.googleClientId)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!clientId) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const g = (window as any).google;
      if (!g || !ref.current) return;
      g.accounts.id.initialize({ client_id: clientId, callback: (r: { credential: string }) => onCredential(r.credential) });
      g.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', shape: 'rectangular', width: 320 });
    };
    document.head.appendChild(script);
    return () => script.remove();
  }, [clientId, onCredential]);
  // Rendered only when the server has a Google client id configured.
  if (!clientId) return null;
  return <div ref={ref} className="flex justify-center" />;
}

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { user, loading, login, register, guest, google } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/dashboard';
  const [form, setForm] = useState({ username: '', email: '', identifier: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'form' | 'guest' | null>(null);

  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, router, next]);

  const run = async (kind: 'form' | 'guest', fn: () => Promise<void>) => {
    setError(null);
    setBusy(kind);
    try {
      await fn();
      router.replace(next);
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = mode === 'login' ? loginSchema.safeParse(form) : registerSchema.safeParse(form);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
      if (fieldErrors.identifier) fieldErrors.identifier = 'Enter your email or username';
      if (mode === 'login' && fieldErrors.password) fieldErrors.password = 'Enter your password';
      return setErrors(fieldErrors);
    }
    setErrors({});
    void run('form', () => (mode === 'login' ? login(form.identifier, form.password) : register(form.username, form.email, form.password)));
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  if (loading || user) return <PageLoader />;

  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <div className="rounded-sheet border border-line bg-surface p-6 shadow-card sm:p-8">
          <h1 className="text-2xl font-bold">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
          <p className="mt-1 text-sm text-muted">{mode === 'login' ? 'Sign in to pick up where you left off.' : 'Keep your stats, friends and achievements.'}</p>

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            {mode === 'register' ? (
              <>
                <Field label="Username" name="username" autoComplete="username" value={form.username} onChange={set('username')} error={errors.username} placeholder="e.g. nova_42" />
                <Field label="Email" name="email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} placeholder="you@example.com" />
              </>
            ) : (
              <Field label="Email or username" name="identifier" autoComplete="username" value={form.identifier} onChange={set('identifier')} error={errors.identifier} />
            )}
            <Field
              label="Password" name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={form.password} onChange={set('password')} error={errors.password} hint={mode === 'register' ? 'At least 8 characters.' : undefined}
            />
            {error && <ErrorNote>{error}</ErrorNote>}
            <Button type="submit" size="lg" className="w-full" loading={busy === 'form'} disabled={busy !== null}>
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>
          <div className="space-y-3">
            <GoogleButton onCredential={(t) => void run('form', () => google(t))} />
            <Button variant="secondary" size="lg" className="w-full" loading={busy === 'guest'} disabled={busy !== null} onClick={() => void run('guest', guest)}>
              Continue as guest
            </Button>
          </div>
        </div>
        <p className="mt-6 text-center text-sm text-muted">
          {mode === 'login' ? (
            <>New to GameHub? <Link href={`/register${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-semibold text-primary hover:underline">Create an account</Link></>
          ) : (
            <>Already have an account? <Link href={`/login${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-semibold text-primary hover:underline">Sign in</Link></>
          )}
        </p>
      </div>
    </div>
  );
}
