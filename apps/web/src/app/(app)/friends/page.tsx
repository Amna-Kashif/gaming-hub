'use client';

import { Activity, Check, Mail, Search, Send, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { C2S, type GameType } from '@playverse/shared';
import { PlayerActions } from '@/components/social';
import { Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, LoadError, PageSkeleton, SectionTitle, Spinner, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';
import { GAME_NAME, timeAgo, useApi } from '@/lib/useApi';

interface Person {
  id: string;
  username: string;
  avatar: string;
  level: number;
  online?: boolean;
  requestId?: string;
}
interface FriendsData {
  friends: Person[];
  incoming: Person[];
  outgoing: Person[];
}
interface InviteRow {
  id: string;
  roomCode: string;
  gameType: GameType;
  createdAt: string;
  fromName: string;
  fromAvatar: string;
}
type ActivityRow = { userId: string; username: string; avatar: string; at: string | null } & ({ type: 'match'; gameType: GameType; result: 'win' | 'loss' } | { type: 'achievement'; achievement: string });

function PersonRow({ p, children, showPresence }: { p: Person; children?: React.ReactNode; showPresence?: boolean }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <Avatar avatar={p.avatar} size={38} online={showPresence ? !!p.online : undefined} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{p.username}</p>
        <p className="text-xs text-muted">Level {p.level}{showPresence ? ` · ${p.online ? 'Online' : 'Offline'}` : ''}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </li>
  );
}
const listCls = 'divide-y divide-line overflow-hidden rounded-card border border-line bg-surface';

export default function FriendsPage() {
  const { socialTick, inviteTick, room, emit } = useRealtime();
  const toast = useToast();
  const router = useRouter();
  const friends = useApi<FriendsData>('/friends', [socialTick]);
  const invites = useApi<{ invites: InviteRow[] }>('/invites', [inviteTick, socialTick]);
  const recent = useApi<{ players: Person[] }>('/players/recent', [socialTick]);
  const activity = useApi<{ activity: ActivityRow[] }>('/friends/activity', [socialTick]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Person[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [removing, setRemoving] = useState<Person | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        setResults((await api<{ users: Person[] }>(`/users/search?q=${encodeURIComponent(q)}`)).users);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [query, socialTick]);

  const refresh = () => {
    void friends.reload();
    void invites.reload();
    void recent.reload();
    void activity.reload();
  };
  const call = async (fn: () => Promise<unknown>, success?: string) => {
    try {
      await fn();
      if (success) toast(success, 'success');
      refresh();
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  if (friends.loading) return <PageSkeleton variant="list" />;
  if (friends.error || !friends.data) return <LoadError message={friends.error} offline={friends.offline} onRetry={friends.reload} />;
  const { friends: list, incoming, outgoing } = friends.data;
  const known = new Set([...list, ...incoming, ...outgoing].map((p) => p.id));
  const canInvite = room?.status === 'lobby';
  const addButton = (p: Person) =>
    known.has(p.id) ? (
      <Badge>{list.some((f) => f.id === p.id) ? 'Friend' : 'Pending'}</Badge>
    ) : (
      <Button size="sm" variant="secondary" onClick={() => call(() => api('/friends/request', { body: { userId: p.id } }), `Request sent to ${p.username}`)}>
        <UserPlus className="size-3.5" /> Add
      </Button>
    );

  return (
    <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
      <div className="space-y-10">
        <div>
          <h1 className="text-4xl">Friends</h1>
          <p className="mt-1.5 text-muted">Find players, manage requests and invite friends into your room.</p>
        </div>

        <section>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search players by username" aria-label="Search players" className="h-12 w-full rounded-xl border border-line bg-surface pr-4 pl-11 text-sm outline-none focus:border-primary" />
            {searching && <Spinner className="absolute top-1/2 right-4 size-4 -translate-y-1/2" />}
          </div>
          {results && (
            <div className="mt-3">
              {results.length === 0 ? <p className="px-2 text-sm text-muted">No players found for “{query.trim()}”.</p> : (
                <ul className={listCls}>{results.map((p) => <PersonRow key={p.id} p={p} showPresence>{addButton(p)}<PlayerActions compact player={p} onChanged={refresh} /></PersonRow>)}</ul>
              )}
            </div>
          )}
        </section>

        <section>
          <SectionTitle>Your friends · {list.length}</SectionTitle>
          {list.length === 0 ? (
            <EmptyState icon={<Users className="size-5" />} title="No friends yet" body="Search for a username above, or add someone you just played with." />
          ) : (
            <ul className={listCls}>
              {list.map((p) => (
                <PersonRow key={p.id} p={p} showPresence>
                  {canInvite && (
                    <Button size="sm" disabled={!p.online} title={p.online ? undefined : 'This friend is offline'} onClick={async () => { const res = await emit(C2S.ROOM_INVITE, { userId: p.id }); toast(res.ok ? `Invitation sent to ${p.username}` : res.error, res.ok ? 'success' : 'error'); }}>
                      <Send className="size-3.5" /> Invite
                    </Button>
                  )}
                  <IconButton label={`Remove ${p.username}`} onClick={() => setRemoving(p)} className="size-8"><UserMinus className="size-4" /></IconButton>
                  <PlayerActions compact player={p} onChanged={refresh} />
                </PersonRow>
              ))}
            </ul>
          )}
          {!canInvite && list.length > 0 && <p className="mt-2 px-1 text-xs text-muted">Create a private room from a game page to invite friends.</p>}
        </section>

        <section>
          <SectionTitle>Friends activity</SectionTitle>
          {!activity.data || activity.data.activity.length === 0 ? (
            <EmptyState icon={<Activity className="size-5" />} title="Nothing to show yet" body="When your friends finish matches or unlock achievements, it appears here." />
          ) : (
            <ul className={listCls}>
              {activity.data.activity.map((a, i) => (
                <li key={`${a.userId}-${a.at}-${i}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <Avatar avatar={a.avatar} size={30} />
                  <p className="min-w-0 flex-1">
                    <b className="font-semibold">{a.username}</b>{' '}
                    {a.type === 'match' ? <>{a.result === 'win' ? 'won' : 'played'} a match of {GAME_NAME[a.gameType]}</> : <>unlocked <span className="font-semibold text-accent">{a.achievement}</span></>}
                  </p>
                  <span className="shrink-0 text-xs text-muted">{timeAgo(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="space-y-10">
        <section>
          <SectionTitle>Game invitations</SectionTitle>
          {!invites.data || invites.data.invites.length === 0 ? (
            <EmptyState icon={<Mail className="size-5" />} title="No pending invitations" />
          ) : (
            <ul className="space-y-2">
              {invites.data.invites.map((i) => (
                <Card key={i.id} className="flex items-center gap-3 p-3">
                  <Avatar avatar={i.fromAvatar} size={38} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm"><b>{i.fromName}</b> invited you</p>
                    <p className="text-xs text-muted">{GAME_NAME[i.gameType]} · {timeAgo(i.createdAt)}</p>
                  </div>
                  <Button size="sm" onClick={() => router.push(`/room/${i.roomCode}`)}>Join</Button>
                  <IconButton label="Decline invitation" onClick={() => call(() => api(`/invites/${i.id}/decline`, { body: {} }))} className="size-8"><X className="size-4" /></IconButton>
                </Card>
              ))}
            </ul>
          )}
        </section>

        <section>
          <SectionTitle>Friend requests</SectionTitle>
          {incoming.length + outgoing.length === 0 ? (
            <EmptyState icon={<UserPlus className="size-5" />} title="No pending requests" />
          ) : (
            <ul className={listCls}>
              {incoming.map((p) => (
                <PersonRow key={p.requestId} p={p}>
                  <Button size="sm" onClick={() => call(() => api(`/friends/requests/${p.requestId}/accept`, { body: {} }), `You and ${p.username} are now friends`)}><Check className="size-3.5" /> Accept</Button>
                  <IconButton label={`Reject ${p.username}`} onClick={() => call(() => api(`/friends/requests/${p.requestId}`, { method: 'DELETE' }))} className="size-8"><X className="size-4" /></IconButton>
                </PersonRow>
              ))}
              {outgoing.map((p) => (
                <PersonRow key={p.requestId} p={p}>
                  <Badge>Sent</Badge>
                  <Button size="sm" variant="ghost" onClick={() => call(() => api(`/friends/requests/${p.requestId}`, { method: 'DELETE' }))}>Cancel</Button>
                </PersonRow>
              ))}
            </ul>
          )}
        </section>

        <section>
          <SectionTitle>Recently played with</SectionTitle>
          {!recent.data || recent.data.players.length === 0 ? (
            <EmptyState icon={<Users className="size-5" />} title="Nobody yet" body="People you meet in online matches appear here." />
          ) : (
            <ul className={listCls}>{recent.data.players.map((p) => <PersonRow key={p.id} p={p} showPresence>{addButton(p)}<PlayerActions compact player={p} onChanged={refresh} /></PersonRow>)}</ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={!!removing} onClose={() => setRemoving(null)} title="Remove friend?" confirmLabel="Remove"
        body={<>{removing?.username} will be removed from your friends list. You can send a new request later.</>}
        onConfirm={() => { const p = removing!; setRemoving(null); void call(() => api(`/friends/${p.id}`, { method: 'DELETE' }), `${p.username} removed`); }}
      />
    </div>
  );
}
