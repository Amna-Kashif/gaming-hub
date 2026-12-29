'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export interface Settings {
  theme: 'dark' | 'light';
  sound: boolean;
  reduceMotion: boolean;
  /** Sound + tab title + (if allowed) a browser notification when it becomes your turn. */
  turnAlerts: boolean;
  /** Toast when a friend invites you to a room. */
  inviteAlerts: boolean;
  /** Use system notifications when the tab is in the background (needs browser permission). */
  browserNotifications: boolean;
}
const DEFAULTS: Settings = { theme: 'light', sound: true, reduceMotion: false, turnAlerts: true, inviteAlerts: true, browserNotifications: false };
const KEY = 'playverse.settings';

const Ctx = createContext<{ settings: Settings; update: (patch: Partial<Settings>) => void }>({ settings: DEFAULTS, update: () => {} });

/** Runs before hydration so the saved theme is applied without a flash. */
export const themeBootScript = `try{var s=JSON.parse(localStorage.getItem('${KEY}')||'{}');var d=document.documentElement;if(s.theme==='dark')d.classList.add('dark');if(s.reduceMotion)d.classList.add('reduce-motion')}catch(e){}`;

let current: Settings = DEFAULTS;
/** Non-reactive access for modules outside React (sound engine). */
export const getSettings = () => current;

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);

  useEffect(() => {
    try {
      const saved = { ...DEFAULTS, ...JSON.parse(window.localStorage.getItem(KEY) ?? '{}') };
      current = saved;
      setSettings(saved);
    } catch {
      /* keep defaults */
    }
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      current = next;
      window.localStorage.setItem(KEY, JSON.stringify(next));
      document.documentElement.classList.toggle('dark', next.theme === 'dark');
      document.documentElement.classList.toggle('reduce-motion', next.reduceMotion);
      return next;
    });
  }, []);

  return <Ctx.Provider value={useMemo(() => ({ settings, update }), [settings, update])}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
