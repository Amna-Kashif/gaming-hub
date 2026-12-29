import { ArrowRight, Bot, Clock, Link2, MessageCircle, RefreshCw, ShieldCheck, Target, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { BRAND, GAME_CATALOG } from '@playverse/shared';
import { GameCover, Logo, TableArt } from '@/components/brand';
import { LandingNavActions, PlayWithFriendsButton } from '@/components/LandingActions';
import { DailyPreview, LeaderboardPreview } from '@/components/LandingLive';
import { ButtonLink } from '@/components/ui';

const STEPS = [
  { n: '1', title: 'Choose a game', body: 'Ludo, Word Battle or Color Clash. Each opens in your browser in a couple of seconds.' },
  { n: '2', title: 'Pick your company', body: 'Share a room code with friends, get seated with players online, or sit down with an AI.' },
  { n: '3', title: 'Play', body: 'Every move is checked by the server and appears on every screen at once.' },
];

const SOCIAL = [
  { icon: UserPlus, title: 'Friends list', body: 'Find players by name, see who is online and invite them straight into your room.' },
  { icon: MessageCircle, title: 'Table talk', body: 'Chat, quick lines and reactions during a match — with mute, block and report always at hand.' },
  { icon: RefreshCw, title: 'Rematch in one tap', body: 'Good game? Go again with the same table, or head back to the lobby to change the rules.' },
  { icon: Target, title: 'Daily challenges', body: 'Three small goals a day. Finish them for bonus XP and watch your level climb.' },
];

const AI = [
  { level: 'Easy', body: 'Plays by the rules without much of a plan. A friendly way to learn.' },
  { level: 'Medium', body: 'Takes the obvious opportunities and avoids the obvious mistakes.' },
  { level: 'Hard', body: 'Weighs risk against reward, times its best cards and answers quickly.' },
];

export default function LandingPage() {
  const featured = GAME_CATALOG[0]!;
  return (
    <div className="overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-line bg-bg">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm font-medium text-muted md:flex" aria-label="Sections">
            <a href="#games" className="hover:text-ink">Games</a>
            <a href="#multiplayer" className="hover:text-ink">Multiplayer</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#challenges" className="hover:text-ink">Challenges</a>
          </nav>
          <LandingNavActions />
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pt-14 pb-16 lg:grid-cols-[1fr_1.05fr] lg:pt-20 lg:pb-24">
          <div>
            <p className="eyebrow">{BRAND.wordmark}</p>
            <h1 className="mt-4 text-[2.9rem] leading-[1.02] sm:text-[4.2rem]">
              Good Games.
              <br />
              <em className="text-accent not-italic">Great Company.</em>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">{BRAND.description}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="#games" size="lg">Explore Games <ArrowRight className="size-4" /></ButtonLink>
              <PlayWithFriendsButton />
            </div>
            <ul className="mt-9 flex flex-wrap gap-x-7 gap-y-2 text-sm text-muted">
              <li className="inline-flex items-center gap-2"><Users className="size-4 text-primary" /> 2–4 players per table</li>
              <li className="inline-flex items-center gap-2"><Bot className="size-4 text-primary" /> AI at three levels</li>
              <li className="inline-flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /> Fair, server-run matches</li>
            </ul>
          </div>
          <TableArt className="mx-auto w-full max-w-xl" />
        </section>

        {/* Featured game */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-[1.1fr_1fr]">
            <div className="overflow-hidden rounded-3xl border border-line shadow-card">
              <GameCover game={featured.id} className="block aspect-[16/10] w-full" />
            </div>
            <div>
              <p className="eyebrow">Featured game</p>
              <h2 className="mt-3 text-4xl">{featured.name}</h2>
              <p className="mt-3 leading-relaxed text-muted">{featured.description}</p>
              <ul className="mt-5 space-y-2 text-sm">
                {featured.howToPlay.slice(0, 3).map((line) => (
                  <li key={line} className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" /> <span className="text-muted">{line}</span></li>
                ))}
              </ul>
              <div className="mt-7 flex flex-wrap items-center gap-4">
                <ButtonLink href={`/games/${featured.id}`}>Play {featured.name}</ButtonLink>
                <span className="inline-flex items-center gap-4 text-sm text-muted">
                  <span className="inline-flex items-center gap-1.5"><Users className="size-4" /> {featured.minPlayers}–{featured.maxPlayers}</span>
                  <span className="inline-flex items-center gap-1.5"><Clock className="size-4" /> {featured.duration}</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Popular games */}
        <section id="games" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Popular games</p>
              <h2 className="mt-3 text-4xl">Three favourites, ready when you are</h2>
            </div>
            <Link href="/games" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">Open the library <ArrowRight className="size-4" /></Link>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {GAME_CATALOG.map((g) => (
              <Link key={g.id} href={`/games/${g.id}`} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-shadow duration-200 hover:shadow-card">
                <div className="aspect-[16/10] overflow-hidden border-b border-line">
                  <GameCover game={g.id} className="block h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-2xl">{g.name}</h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{g.description}</p>
                  <p className="mt-4 flex items-center gap-4 border-t border-line pt-4 text-xs font-medium text-muted">
                    <span className="inline-flex items-center gap-1.5"><Users className="size-3.5" /> {g.minPlayers}–{g.maxPlayers} players</span>
                    <span className="inline-flex items-center gap-1.5"><Clock className="size-3.5" /> {g.duration}</span>
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Multiplayer + AI */}
        <section id="multiplayer" className="scroll-mt-20 bg-forest text-ivory">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 lg:grid-cols-2">
            <div>
              <p className="eyebrow !text-wood">Online multiplayer</p>
              <h2 className="mt-3 text-4xl">The same table, wherever everyone is</h2>
              <p className="mt-4 max-w-md leading-relaxed text-ivory/75">
                Open a private room and share the code, or join the queue and be seated with players looking for the same game.
                If your connection drops, your seat is held and the match is waiting when you return.
              </p>
              <dl className="mt-8 grid gap-5 sm:grid-cols-2">
                {[[Link2, 'Private rooms', 'A six-character code or a link. Nobody else gets in.'], [Users, 'Quick matchmaking', 'Seated by game, table size and, if you like, similar skill.']].map(([Icon, t, b]) => {
                  const I = Icon as typeof Users;
                  return (
                    <div key={t as string} className="border-t border-ivory/20 pt-4">
                      <dt className="flex items-center gap-2 font-semibold"><I className="size-4 text-wood" /> {t as string}</dt>
                      <dd className="mt-1 text-sm text-ivory/70">{b as string}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
            <div className="rounded-3xl bg-ivory/[0.06] p-7 ring-1 ring-ivory/15">
              <p className="eyebrow !text-wood">AI opponents</p>
              <h3 className="mt-3 text-2xl">Nobody around? There is always a game.</h3>
              <ul className="mt-6 space-y-4">
                {AI.map((a, i) => (
                  <li key={a.level} className="flex gap-4">
                    <span className="mt-1 flex gap-1" aria-hidden>
                      {[0, 1, 2].map((d) => <span key={d} className={`h-4 w-1.5 rounded-full ${d <= i ? 'bg-wood' : 'bg-ivory/20'}`} />)}
                    </span>
                    <span>
                      <span className="block font-semibold">{a.level}</span>
                      <span className="block text-sm text-ivory/70">{a.body}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-ivory/15 pt-4 text-sm text-ivory/60">AI players follow exactly the same rules you do and never see your cards.</p>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
          <p className="eyebrow">How it works</p>
          <h2 className="mt-3 max-w-xl text-4xl">From hello to first move in under a minute</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n}>
                <span className="font-display text-5xl font-semibold text-line">{s.n}</span>
                <h3 className="mt-3 text-2xl">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Social */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <p className="eyebrow">Better together</p>
            <h2 className="mt-3 max-w-xl text-4xl">Made for the people you play with</h2>
            <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {SOCIAL.map((f) => (
                <div key={f.title} className="flex gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised text-primary"><f.icon className="size-5" /></span>
                  <div>
                    <h3 className="text-xl">{f.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{f.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Daily challenges + leaderboard */}
        <section id="challenges" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
          <div className="grid gap-14 lg:grid-cols-[1.5fr_1fr]">
            <div>
              <p className="eyebrow">Today’s challenges</p>
              <h2 className="mt-3 text-4xl">A little something to play for, every day</h2>
              <p className="mt-3 mb-8 max-w-lg text-muted">These are today’s goals. They reset at midnight UTC and are the same for everyone.</p>
              <DailyPreview />
            </div>
            <div>
              <p className="eyebrow">Leaderboard</p>
              <h2 className="mt-3 mb-8 text-3xl">Top players</h2>
              <LeaderboardPreview />
              <Link href="/leaderboards" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">See all rankings <ArrowRight className="size-4" /></Link>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-5 pb-20">
          <div className="rounded-3xl border border-line bg-raised px-6 py-14 text-center sm:px-12">
            <h2 className="text-4xl">Pull up a chair.</h2>
            <p className="mx-auto mt-3 max-w-md text-muted">Start as a guest in one click. Create an account whenever you want to keep your stats, friends and achievements.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/games" size="lg">Explore Games</ButtonLink>
              <ButtonLink href="/register" size="lg" variant="secondary">Create account</ButtonLink>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm text-muted">{BRAND.tagline} Casual games for friends, family and friendly rivals.</p>
          </div>
          <nav aria-label="Games">
            <p className="text-sm font-semibold">Games</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {GAME_CATALOG.map((g) => <li key={g.id}><Link href={`/games/${g.id}`} className="hover:text-ink">{g.name}</Link></li>)}
            </ul>
          </nav>
          <nav aria-label="Account">
            <p className="text-sm font-semibold">{BRAND.name}</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li><Link href="/games" className="hover:text-ink">Games library</Link></li>
              <li><Link href="/leaderboards" className="hover:text-ink">Leaderboards</Link></li>
              <li><Link href="/login" className="hover:text-ink">Sign in</Link></li>
              <li><Link href="/register" className="hover:text-ink">Create account</Link></li>
            </ul>
          </nav>
        </div>
        <p className="border-t border-line py-5 text-center text-xs text-muted">© {new Date().getFullYear()} {BRAND.name}. All game artwork is original.</p>
      </footer>
    </div>
  );
}
