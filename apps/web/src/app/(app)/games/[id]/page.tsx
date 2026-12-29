'use client';

import { ArrowLeft, Clock, Heart, Users } from 'lucide-react';
import Link from 'next/link';
import { notFound, useParams } from 'next/navigation';
import { GameCover } from '@/components/brand';
import { PlayModes } from '@/components/PlayModes';
import { Button, cx } from '@/components/ui';
import { activityLine, useCatalog } from '@/lib/useCatalog';

export default function GameDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { games, favorites, toggleFavorite } = useCatalog();
  const game = games.find((g) => g.id === id);
  if (!game) notFound();
  const fav = favorites.includes(game.id);
  const live = activityLine(game.activity);

  return (
    <div>
      <Link href="/games" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> All games
      </Link>

      <div className="mt-5 grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div className="overflow-hidden rounded-3xl border border-line shadow-card">
          <GameCover game={game.id} className="block aspect-[16/9] w-full" />
        </div>
        <div>
          <p className="eyebrow">{game.tagline}</p>
          <h1 className="mt-2 text-5xl">{game.name}</h1>
          <p className="mt-4 leading-relaxed text-muted">{game.description}</p>
          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
            <li className="inline-flex items-center gap-2"><Users className="size-4" /> {game.minPlayers}–{game.maxPlayers} players</li>
            <li className="inline-flex items-center gap-2"><Clock className="size-4" /> {game.duration}</li>
            {live && <li className="inline-flex items-center gap-2 font-semibold text-teal"><span className="size-1.5 rounded-full bg-teal" /> {live}</li>}
          </ul>
          <Button variant="secondary" size="sm" className="mt-6" aria-pressed={fav} onClick={() => toggleFavorite(game.id)}>
            <Heart className={cx('size-4', fav && 'fill-accent text-accent')} /> {fav ? 'In your favorites' : 'Add to favorites'}
          </Button>
        </div>
      </div>

      <h2 className="mt-12 mb-4 text-2xl">Choose how to play</h2>
      <PlayModes game={game} />

      <section className="mt-12 grid gap-8 border-t border-line pt-10 lg:grid-cols-[1fr_2fr]">
        <div>
          <h2 className="text-2xl">How to play</h2>
          <p className="mt-2 text-sm text-muted">The basics. Hosts can adjust the house rules in the lobby before a match starts.</p>
        </div>
        <ol className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
          {game.howToPlay.map((step, i) => (
            <li key={step} className="flex gap-3 text-sm leading-relaxed">
              <span className="font-display text-xl leading-none font-semibold text-accent">{i + 1}</span>
              <span className="text-muted">{step}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
