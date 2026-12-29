'use client';

import { LogOut, MonitorSmartphone } from 'lucide-react';
import { useState } from 'react';
import { passwordChangeSchema, upgradeGuestSchema } from '@playverse/validation';
import { Avatar, Button, Card, EmptyState, ErrorNote, Field, Segmented, Skeleton, Toggle, useToast } from '@/components/ui';
import { type Me, api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSettings } from '@/lib/settings';
import { sfx } from '@/lib/sound';
import { useApi } from '@/lib/useApi';

interface Privacy {
  chatEnabled: boolean;
  friendRequests: 'everyone' | 'nobody';
  gameInvites: 'friends' | 'nobody';
  showOnline: boolean;
}

export default function SettingsPage() {
  const { user, logout, setSession, setUser } = useAuth();
  const { settings, update } = useSettings();
  const toast = useToast();
  const privacy = useApi<{ settings: Privacy }>('/settings');
  const blocked = useApi<{ blocked: Array<{ id: string; username: string; avatar: string }> }>('/blocks');
  const [local, setLocal] = useState<Partial<Privacy>>({});
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [up, setUp] = useState({ email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!user) return null;
  const p: Privacy | null = privacy.data ? { ...privacy.data.settings, ...local } : null;

  const setPrivacy = async (patch: Partial<Privacy>) => {
    const before = local;
    setLocal({ ...local, ...patch });
    try {
      await api('/settings', { method: 'PATCH', body: patch });
    } catch (e: any) {
      setLocal(before);
      toast(e.message, 'error');
    }
  };
  const submit = (key: string, schema: { safeParse: (v: unknown) => any }, value: unknown, fn: (data: any) => Promise<void>) => async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse(value);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setError(null);
    setBusy(key);
    try {
      await fn(parsed.data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };
  const signOut = async (everywhere: boolean) => {
    setBusy(everywhere ? 'all' : 'out');
    await logout(everywhere); // the app shell sends signed-out users to the landing page
  };
  const enableBrowserNotifications = async (on: boolean) => {
    if (!on) return update({ browserNotifications: false });
    if (typeof Notification === 'undefined') return toast('This browser does not support notifications.', 'error');
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') return toast('Notifications are blocked for this site in your browser settings.', 'error');
    update({ browserNotifications: true });
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-4xl">Settings</h1>
        <p className="mt-1.5 text-muted">Appearance, notifications, privacy and account security.</p>
      </div>

      <Card>
        <h2 className="text-xl">Experience</h2>
        <div className="mt-3 flex items-center justify-between gap-4 py-2.5">
          <span>
            <span className="block text-sm font-semibold">Theme</span>
            <span className="block text-xs text-muted">Light is warm ivory; dark is deep forest.</span>
          </span>
          <Segmented size="sm" value={settings.theme} onChange={(theme) => update({ theme })} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        </div>
        <Toggle label="Sound effects" description="Dice, cards, correct answers and victory jingles." checked={settings.sound} onChange={(sound) => { update({ sound }); if (sound) setTimeout(() => sfx.correct(), 30); }} />
        <Toggle label="Reduce motion" description="Turns off board, card and confetti animations." checked={settings.reduceMotion} onChange={(reduceMotion) => update({ reduceMotion })} />
      </Card>

      <Card>
        <h2 className="text-xl">Notifications</h2>
        <div className="mt-2">
          <Toggle label="Turn alerts" description="A sound and a tab-title reminder when it is your move." checked={settings.turnAlerts} onChange={(turnAlerts) => update({ turnAlerts })} />
          <Toggle label="Game invitations" description="Show a banner when a friend invites you to a room." checked={settings.inviteAlerts} onChange={(inviteAlerts) => update({ inviteAlerts })} />
          <Toggle label="System notifications" description="Use your device’s notifications when GameHub is in a background tab." checked={settings.browserNotifications} onChange={(v) => void enableBrowserNotifications(v)} />
        </div>
      </Card>

      <Card>
        <h2 className="text-xl">Privacy</h2>
        {!p ? (
          <div className="mt-3 space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : (
          <div className="mt-2">
            <Toggle label="Chat" description="See and send messages in rooms. Reactions stay on." checked={p.chatEnabled} onChange={(chatEnabled) => void setPrivacy({ chatEnabled })} />
            <Toggle label="Friend requests" description="Let other players send you friend requests." checked={p.friendRequests === 'everyone'} onChange={(v) => void setPrivacy({ friendRequests: v ? 'everyone' : 'nobody' })} />
            <Toggle label="Game invitations from friends" description="Let friends invite you into their rooms." checked={p.gameInvites === 'friends'} onChange={(v) => void setPrivacy({ gameInvites: v ? 'friends' : 'nobody' })} />
            <Toggle label="Show when I’m online" description="Friends see a green dot next to your name." checked={p.showOnline} onChange={(showOnline) => void setPrivacy({ showOnline })} />
          </div>
        )}
      </Card>

      <Card>
        <h2 className="text-xl">Blocked players</h2>
        <p className="mt-1 text-sm text-muted">Blocked players cannot message you, invite you, send requests or join your rooms.</p>
        <div className="mt-4">
          {!blocked.data ? (
            <Skeleton className="h-12" />
          ) : blocked.data.blocked.length === 0 ? (
            <EmptyState title="You have not blocked anyone" />
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {blocked.data.blocked.map((b) => (
                <li key={b.id} className="flex items-center gap-3 px-3 py-2">
                  <Avatar avatar={b.avatar} size={32} />
                  <span className="flex-1 truncate text-sm font-semibold">{b.username}</span>
                  <Button size="sm" variant="secondary" onClick={async () => { try { await api(`/blocks/${b.id}`, { method: 'DELETE' }); toast(`${b.username} unblocked`, 'success'); void blocked.reload(); } catch (e: any) { toast(e.message, 'error'); } }}>Unblock</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {user.isGuest ? (
        <Card>
          <h2 className="text-xl">Create your account</h2>
          <p className="mt-1 text-sm text-muted">You are playing as a guest. Add an email and password to keep <b>{user.username}</b>, your stats and your friends.</p>
          <form
            className="mt-4 space-y-4" noValidate
            onSubmit={submit('upgrade', upgradeGuestSchema, up, async (data) => {
              const res = await api<{ user: Me }>('/auth/upgrade', { body: data });
              setUser(res.user);
              toast('Account created — your progress is safe.', 'success');
            })}
          >
            <Field label="Email" type="email" autoComplete="email" value={up.email} onChange={(e) => setUp({ ...up, email: e.target.value })} />
            <Field label="Password" type="password" autoComplete="new-password" hint="At least 8 characters." value={up.password} onChange={(e) => setUp({ ...up, password: e.target.value })} />
            {error && <ErrorNote>{error}</ErrorNote>}
            <Button type="submit" loading={busy === 'upgrade'}>Save account</Button>
          </form>
        </Card>
      ) : user.hasPassword ? (
        <Card>
          <h2 className="text-xl">Change password</h2>
          <p className="mt-1 text-sm text-muted">Changing your password signs you out on every other device.</p>
          <form
            className="mt-4 space-y-4" noValidate
            onSubmit={submit('password', passwordChangeSchema, pw, async (data) => {
              const res = await api<{ token: string }>('/auth/password', { body: data });
              setSession(res.token);
              setPw({ currentPassword: '', newPassword: '' });
              toast('Password changed', 'success');
            })}
          >
            <Field label="Current password" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            <Field label="New password" type="password" autoComplete="new-password" hint="At least 8 characters." value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
            {error && <ErrorNote>{error}</ErrorNote>}
            <Button type="submit" loading={busy === 'password'}>Update password</Button>
          </form>
        </Card>
      ) : null}

      <Card>
        <h2 className="text-xl">Sessions</h2>
        <p className="mt-1 text-sm text-muted">Signed in as <b>{user.username}</b>{user.email ? ` (${user.email})` : ''}.</p>
        {user.isGuest && <p className="mt-2 text-sm text-coral">Signing out of a guest account loses access to it permanently.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" loading={busy === 'out'} onClick={() => signOut(false)}><LogOut className="size-4" /> Sign out</Button>
          <Button variant="danger" loading={busy === 'all'} onClick={() => signOut(true)}><MonitorSmartphone className="size-4" /> Sign out everywhere</Button>
        </div>
      </Card>
    </div>
  );
}
