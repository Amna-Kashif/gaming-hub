'use client';

import { Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { Button, ButtonLink, useToast } from './ui';

/** "Play with Friends": signed-in players go to the library; newcomers get an instant guest account first. */
export function PlayWithFriendsButton() {
  const { user, guest } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="lg"
      variant="secondary"
      loading={busy}
      onClick={async () => {
        if (user) return router.push('/games');
        setBusy(true);
        try {
          await guest();
          router.push('/games');
        } catch (e: any) {
          toast(e.message, 'error');
          setBusy(false);
        }
      }}
    >
      <Users className="size-4" /> Play with Friends
    </Button>
  );
}

export function LandingNavActions() {
  const { user, loading } = useAuth();
  if (loading) return <div className="h-10 w-36" />;
  if (user) return <ButtonLink href="/dashboard">Open dashboard</ButtonLink>;
  return (
    <div className="flex items-center gap-2">
      <ButtonLink href="/login" variant="ghost">Sign in</ButtonLink>
      <ButtonLink href="/register" className="hidden sm:inline-flex">Create account</ButtonLink>
    </div>
  );
}
