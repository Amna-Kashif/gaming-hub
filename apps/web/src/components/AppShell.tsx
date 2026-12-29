'use client';

import { Gamepad2, Home, Loader2, Settings, Swords, Trophy, UserRound, Users, WifiOff, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { C2S, GAME_CATALOG } from '@playverse/shared';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import { Logo } from './brand';
import { Avatar, Button, PageLoader, cx } from './ui';

const NAV = [
  { href: '/dashboard', label: 'Home', icon: Home },
  { href: '/games', label: 'Games', icon: Gamepad2 },
  { href: '/friends', label: 'Friends', icon: Users },
  { href: '/leaderboards', label: 'Leaderboards', short: 'Ranks', icon: Trophy },
  { href: '/profile', label: 'Profile', icon: UserRound },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, signedOut } = useAuth();
  const { connected, room, queue, emit } = useRealtime();
  const pathname = usePathname();
  const router = useRouter();
  const inRoom = pathname.startsWith('/room/');

  useEffect(() => {
    if (!loading && !user) router.replace(signedOut ? '/' : `/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, signedOut, router, pathname]);

  if (loading || !user) return <PageLoader />;

  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const gameName = (id?: string) => GAME_CATALOG.find((g) => g.id === id)?.name ?? 'Match';

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:shadow-card">Skip to content</a>

      {/* Desktop: a calm top bar. Phones get a compact header plus a bottom tab bar (below). */}
      <header className={cx('sticky top-0 z-30 border-b border-line bg-bg', inRoom && 'max-md:hidden')}>
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 md:h-16 md:px-8">
          <Logo href="/dashboard" />
          <nav className="hidden h-full items-stretch gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined} className={cx('relative inline-flex items-center px-3.5 text-sm font-medium transition-colors', active(n.href) ? 'text-ink' : 'text-muted hover:text-ink')}>
                {n.label}
                {active(n.href) && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-accent" />}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            <Link href="/settings" aria-label="Settings" aria-current={active('/settings') ? 'page' : undefined} className={cx('grid size-9 place-items-center rounded-lg hover:bg-raised', active('/settings') ? 'text-ink' : 'text-muted')}>
              <Settings className="size-[18px]" />
            </Link>
            <Link href="/profile" className="flex items-center gap-2.5 rounded-xl py-1 pr-1 pl-1 hover:bg-raised md:pr-3" aria-label={`${user.username}, level ${user.level}`}>
              <Avatar avatar={user.avatar} size={32} />
              <span className="hidden min-w-0 md:block">
                <span className="block max-w-28 truncate text-[13px] leading-tight font-semibold">{user.username}</span>
                <span className="block text-[11px] leading-tight text-muted">Level {user.level}{user.isGuest ? ' · Guest' : ''}</span>
              </span>
            </Link>
          </div>
        </div>
      </header>

      {/* Status strips */}
      <div>
        {!connected && (
          <div role="status" className="flex items-center justify-center gap-2 border-b border-amber/30 bg-amber/12 px-4 py-1.5 text-xs font-semibold text-amber">
            <WifiOff className="size-3.5" /> Reconnecting to the game server…
          </div>
        )}
        {queue && (
          <div role="status" className="flex items-center justify-center gap-3 border-b border-line bg-raised px-4 py-1.5 text-xs font-semibold">
            <Loader2 className="size-3.5 animate-spin text-accent" /> Finding players for {gameName(queue.gameType)} ({queue.waiting}/{queue.players}){queue.skill === 'similar' ? ' · similar skill' : ''}
            <button onClick={() => void emit(C2S.QUEUE_LEAVE)} className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 hover:border-primary/50">
              <X className="size-3" /> Cancel
            </button>
          </div>
        )}
        {room && !inRoom && room.status !== 'finished' && (
          <div role="status" className="flex items-center justify-center gap-3 border-b border-teal/30 bg-teal/12 px-4 py-1.5 text-xs font-semibold text-teal">
            <Swords className="size-3.5" /> {room.status === 'playing' ? `${gameName(room.gameType)} match in progress` : `You are in a ${gameName(room.gameType)} room (${room.code})`}
            <Button size="sm" className="!h-6 !px-2.5 !text-[11px]" onClick={() => router.push(`/room/${room.code}`)}>
              Return
            </Button>
          </div>
        )}
      </div>

      <main id="main" className={cx('mx-auto w-full max-w-6xl px-4 pt-6 md:px-8 md:pt-10', inRoom ? 'pb-24' : 'pb-24 md:pb-16')}>{children}</main>

      {/* Phone bottom tab bar */}
      <nav className={cx('fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden', inRoom && 'hidden')} aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined} className={cx('relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', active(n.href) ? 'text-ink' : 'text-muted')}>
            {active(n.href) && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-accent" />}
            <n.icon className="size-5" />
            {n.short ?? n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
