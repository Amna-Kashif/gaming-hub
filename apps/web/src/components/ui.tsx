'use client';

import { AnimatePresence, motion } from 'motion/react';
import { Castle, CheckCircle2, Crown, Diamond, Dice5, Flame, Info, Leaf, Loader2, Moon, Navigation, Star, Sun, Waves, WifiOff, X, XCircle } from 'lucide-react';
import Link from 'next/link';
import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import { AVATAR_LABELS, type AvatarId } from '@playverse/shared';

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

// ------------------------------------------------------------------ Button

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
type Size = 'sm' | 'md' | 'lg';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-strong shadow-soft',
  accent: 'bg-accent-strong text-white hover:brightness-110 shadow-soft',
  secondary: 'bg-surface text-ink border border-line hover:border-primary/50 hover:bg-raised/60',
  ghost: 'text-ink hover:bg-raised',
  danger: 'text-coral border border-coral/35 hover:bg-coral/10',
};
const SIZES: Record<Size, string> = { sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg', md: 'h-10 px-4 text-sm gap-2 rounded-xl', lg: 'h-12 px-6 text-[15px] gap-2 rounded-xl' };
const BTN = 'inline-flex items-center justify-center font-semibold transition-[background,transform,border-color,filter] duration-150 active:translate-y-px disabled:opacity-50 disabled:active:translate-y-0 whitespace-nowrap select-none';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...rest }, ref) {
  return (
    <button ref={ref} className={cx(BTN, VARIANTS[variant], SIZES[size], className)} disabled={disabled || loading} {...rest}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function ButtonLink({ href, variant = 'primary', size = 'md', className, children }: { href: string; variant?: Variant; size?: Size; className?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={cx(BTN, VARIANTS[variant], SIZES[size], className)}>
      {children}
    </Link>
  );
}

export function IconButton({ label, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink disabled:opacity-40', className)} {...rest}>
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ Surfaces

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('rounded-card border border-line bg-surface p-5', className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-lg">{children}</h2>
      {action}
    </div>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: React.ReactNode; tone?: 'neutral' | 'primary' | 'teal' | 'coral' | 'amber'; className?: string }) {
  const tones = {
    neutral: 'bg-raised text-muted border-line',
    primary: 'bg-primary/10 text-primary border-primary/25',
    teal: 'bg-teal/12 text-teal border-teal/30',
    coral: 'bg-coral/12 text-coral border-coral/30',
    amber: 'bg-amber/12 text-amber border-amber/35',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold', tones[tone], className)}>{children}</span>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-5 animate-spin text-primary', className)} aria-label="Loading" />;
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted">
      <Spinner className="size-7" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

/** Placeholder block shown while content loads. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} aria-hidden />;
}
export function PageSkeleton({ variant = 'page' }: { variant?: 'page' | 'list' }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-6">
      {variant === 'page' && (
        <>
          <Skeleton className="h-9 w-56" />
          <div className="grid gap-4 md:grid-cols-3">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        </>
      )}
      <div className="space-y-2">
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-14" />)}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-line px-6 py-9 text-center">
      {icon && <div className="mb-3 grid size-11 place-items-center rounded-xl bg-raised text-muted">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-coral/30 bg-coral/10 px-3 py-2 text-sm text-coral">
      <XCircle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Shown when a page could not load; distinguishes "you are offline / server unreachable" from other errors. */
export function LoadError({ message, offline, onRetry }: { message?: string | null; offline?: boolean; onRetry?: () => void }) {
  return (
    <div className="mx-auto max-w-md pt-8">
      <EmptyState
        icon={offline ? <WifiOff className="size-5" /> : <XCircle className="size-5" />}
        title={offline ? 'We can’t reach GameHub right now' : 'Something went wrong'}
        body={offline ? 'Check your internet connection. Your matches are kept safe on the server and will be waiting when you are back.' : (message ?? 'Please try again.')}
        action={onRetry && <Button onClick={onRetry}>Try again</Button>}
      />
    </div>
  );
}

// ------------------------------------------------------------------ Avatar

function PawnGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="12" cy="6.5" r="3.5" />
      <path d="M8.2 11h7.6l-1.3 1.6c.6 2.4 1.7 4.2 3.5 5.6V20H6v-1.8c1.800-1.400 2.900-3.200 3.500-5.600z" />
    </svg>
  );
}
const EMBLEMS: Record<string, React.ComponentType<{ size?: number | string; strokeWidth?: number }> | 'pawn'> = {
  fox: 'pawn', owl: Dice5, cat: Star, panda: Crown, robot: Castle, rocket: Navigation, ghost: Moon, dragon: Flame, octopus: Waves, unicorn: Diamond, alien: Leaf, tiger: Sun,
};
const AVATAR_TINT = ['#B8443E', '#3F7A56', '#2F5673', '#3B6E8F', '#5E8C4A', '#C9932F'];
export const avatarLabel = (avatar: string) => AVATAR_LABELS[avatar?.replace('preset:', '') as AvatarId] ?? 'Player';

/** Original GameHub emblem avatars: a tinted disc with a game-piece glyph. */
export function Avatar({ avatar, size = 40, online, className }: { avatar: string; size?: number; online?: boolean; className?: string }) {
  const id = avatar?.replace('preset:', '') ?? 'fox';
  const keys = Object.keys(EMBLEMS);
  const tint = AVATAR_TINT[Math.max(0, keys.indexOf(id)) % AVATAR_TINT.length]!;
  const Glyph = EMBLEMS[id] ?? 'pawn';
  return (
    <span className={cx('relative inline-grid shrink-0 place-items-center rounded-full', className)} style={{ width: size, height: size, background: `color-mix(in srgb, ${tint} 18%, var(--surface))`, border: `1.5px solid ${tint}`, color: tint }} aria-hidden>
      {Glyph === 'pawn' ? <PawnGlyph size={size * 0.56} /> : <Glyph size={size * 0.5} strokeWidth={2.2} />}
      {online !== undefined && (
        <span className={cx('absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface', online ? 'bg-teal' : 'bg-line')} />
      )}
    </span>
  );
}

// ------------------------------------------------------------------ Form controls

export function Field({ label, error, hint, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={!!error}
        className={cx('h-11 w-full rounded-xl border bg-bg px-3.5 text-sm outline-none transition-colors placeholder:text-muted/70 focus:border-primary', error ? 'border-coral' : 'border-line')}
        {...rest}
      />
      {error ? <p className="mt-1 text-xs text-coral">{error}</p> : hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md' }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: React.ReactNode }>; size?: 'sm' | 'md' }) {
  return (
    <div role="tablist" className="inline-flex rounded-xl border border-line bg-raised p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('rounded-lg font-semibold transition-colors', size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-[13px]', value === o.value ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <label className={cx('flex items-center justify-between gap-4 py-2.5', disabled ? 'opacity-50' : 'cursor-pointer')}>
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-primary' : 'bg-line')}
      >
        <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left]', checked ? 'left-[22px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

// ------------------------------------------------------------------ Modal

export function Modal({ open, onClose, title, children, width = 440 }: { open: boolean; onClose?: () => void; title?: string; children: React.ReactNode; width?: number }) {
  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-end bg-[#141c17]/55 p-0 sm:place-items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
          <motion.div
            role="dialog"
            aria-modal
            aria-label={title}
            className="max-h-[92dvh] w-full overflow-y-auto rounded-t-sheet border border-line bg-surface p-6 shadow-card sm:rounded-sheet"
            style={{ maxWidth: width }}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            {(title || onClose) && (
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="text-xl">{title}</h2>
                {onClose && (
                  <IconButton label="Close" onClick={onClose}>
                    <X className="size-4" />
                  </IconButton>
                )}
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Standard "are you sure?" dialog for destructive actions. */
export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onClose, tone = 'danger' }: { open: boolean; title: string; body: React.ReactNode; confirmLabel: string; onConfirm: () => void; onClose: () => void; tone?: 'danger' | 'primary' }) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="text-sm leading-relaxed text-muted">{body}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ Toasts

type ToastTone = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  action?: { label: string; onClick: () => void };
}
const ToastCtx = createContext<(message: string, tone?: ToastTone, action?: ToastItem['action']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((message: string, tone: ToastTone = 'info', action?: ToastItem['action']) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev.slice(-3), { id, tone, message, action }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), action ? 9000 : 4200);
  }, []);
  const icons = useMemo(() => ({ info: <Info className="size-4 text-primary" />, success: <CheckCircle2 className="size-4 text-teal" />, error: <XCircle className="size-4 text-coral" /> }), []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div key={t.id} layout initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-surface py-2 pr-2 pl-3.5 text-sm shadow-card">
              {icons[t.tone]}
              <span className="py-1">{t.message}</span>
              {t.action && (
                <Button size="sm" onClick={() => { t.action!.onClick(); setItems((prev) => prev.filter((x) => x.id !== t.id)); }}>
                  {t.action.label}
                </Button>
              )}
              {!t.action && <span className="w-1.5" />}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
