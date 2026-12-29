import Link from 'next/link';
import { BRAND, type GameType } from '@playverse/shared';

/** The GameHub mark: a game tile with four pips — one of them is "your seat". */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#24372E" />
      <rect x="7" y="7" width="7.5" height="7.5" rx="2.4" fill="#F4F0E8" />
      <rect x="17.5" y="7" width="7.5" height="7.5" rx="3.75" fill="#D9A441" />
      <rect x="7" y="17.500" width="7.5" height="7.5" rx="2.4" fill="#F4F0E8" />
      <rect x="17.5" y="17.500" width="7.5" height="7.5" rx="2.4" fill="#F4F0E8" />
    </svg>
  );
}

export function Logo({ href = '/', compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5" aria-label={`${BRAND.name} home`}>
      <LogoMark />
      {!compact && <span className="font-display text-[19px] font-semibold tracking-tight">{BRAND.name}</span>}
    </Link>
  );
}

export const GAME_ACCENT: Record<GameType, string> = { ludo: '#B8443E', 'word-battle': '#24372E', 'color-clash': '#3B6E8F' };

/* ---------------------------------------------------------------------------------------------
   Table-top artwork. Everything below is rendered, not illustrated: felt, paper and maple grain come
   from SVG noise filters, objects carry a thickness edge, a bevel highlight and a soft contact shadow,
   and the light always comes from the top-left. No stock images are used, so it stays crisp and original.
   --------------------------------------------------------------------------------------------- */
const P = { forest: '#24372E', ivory: '#F4F0E8', accent: '#3F6C8C', mustard: '#D2A84C', beige: '#D9D0BD', charcoal: '#242824', red: '#B8443E', green: '#3F7A56', yellow: '#D9A441', blue: '#3F6C8C', lake: '#3B6E8F', moss: '#5E8C4A', honey: '#D9A036', clay: '#C2573F' };
const serif = 'var(--font-fraunces), Georgia, serif';
const sans = 'var(--font-dm-sans), system-ui, sans-serif';

function mix(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
const lighten = (c: string, t: number) => mix(c, '#ffffff', t);
const darken = (c: string, t: number) => mix(c, '#000000', t);

const PAWNS = { red: P.red, green: P.green, yellow: P.yellow, blue: P.blue } as const;
type PawnColor = keyof typeof PAWNS;
const PIPS: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]], 2: [[0.28, 0.28], [0.72, 0.72]], 3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]], 5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.28, 0.25], [0.72, 0.25], [0.28, 0.5], [0.72, 0.5], [0.28, 0.75], [0.72, 0.75]],
};

/** Gradients, noise filters and clip shapes shared by every object in one scene. */
function Defs({ id }: { id: string }) {
  return (
    <defs>
      <filter id={`${id}-blur2`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2" /></filter>
      <filter id={`${id}-blur5`} x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5" /></filter>
      <filter id={`${id}-felt-dark`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.5 0 0 0 -0.62" />
      </filter>
      <filter id={`${id}-felt-light`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="11" />
        <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.4 0 0 0 -0.7" />
      </filter>
      <filter id={`${id}-paper`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="3" seed="8" />
        <feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.3  0 0 0 0 0.22  0.9 0 0 0 -0.3" />
      </filter>
      <filter id={`${id}-grain`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.015 0.55" numOctaves="3" seed="6" />
        <feColorMatrix values="0 0 0 0 0.55  0 0 0 0 0.42  0 0 0 0 0.2  1.7 0 0 0 -0.55" />
      </filter>
      <clipPath id={`${id}-clip-card`} clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.14" ry="0.097" /></clipPath>
      <clipPath id={`${id}-clip-tile`} clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.16" ry="0.16" /></clipPath>
      <clipPath id={`${id}-clip-die`} clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.19" ry="0.19" /></clipPath>
      <radialGradient id={`${id}-vig`} cx="50%" cy="46%" r="75%"><stop offset="55%" stopColor="#000" stopOpacity="0" /><stop offset="100%" stopColor="#000" stopOpacity="0.5" /></radialGradient>
      <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.12" /><stop offset="0.55" stopColor="#fff" stopOpacity="0" /></linearGradient>
      <linearGradient id={`${id}-die`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFFEFA" /><stop offset="1" stopColor="#E4DCCA" /></linearGradient>
      <radialGradient id={`${id}-pip`} cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#5A5F58" /><stop offset="0.5" stopColor="#242824" /><stop offset="1" stopColor="#111412" /></radialGradient>
      <linearGradient id={`${id}-maple`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F3E4BE" /><stop offset="1" stopColor="#E0C98F" /></linearGradient>
      <linearGradient id={`${id}-frame`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3C5246" /><stop offset="0.5" stopColor="#24372E" /><stop offset="1" stopColor="#16221C" /></linearGradient>
      <linearGradient id={`${id}-board`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FBF7EC" /><stop offset="1" stopColor="#EAE2D0" /></linearGradient>
      {(Object.keys(PAWNS) as PawnColor[]).map((k) => (
        <g key={k}>
          <linearGradient id={`${id}-pb-${k}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={lighten(PAWNS[k], 0.25)} /><stop offset="0.45" stopColor={PAWNS[k]} /><stop offset="1" stopColor={darken(PAWNS[k], 0.35)} /></linearGradient>
          <radialGradient id={`${id}-ph-${k}`} cx="35%" cy="30%" r="75%"><stop offset="0" stopColor={lighten(PAWNS[k], 0.65)} /><stop offset="0.35" stopColor={lighten(PAWNS[k], 0.1)} /><stop offset="1" stopColor={darken(PAWNS[k], 0.4)} /></radialGradient>
        </g>
      ))}
    </defs>
  );
}

/** Felt surface with fibre noise, a corner vignette and a soft diagonal light. */
function Felt({ id, w, h, base, rx = 0 }: { id: string; w: number; h: number; base: string; rx?: number }) {
  return (
    <g clipPath={`url(#${id}-felt-clip-${w}x${h})`}>
      <clipPath id={`${id}-felt-clip-${w}x${h}`}><rect width={w} height={h} rx={rx} /></clipPath>
      <rect width={w} height={h} rx={rx} fill={base} />
      <rect width={w} height={h} rx={rx} filter={`url(#${id}-felt-dark)`} opacity="0.55" />
      <rect width={w} height={h} rx={rx} filter={`url(#${id}-felt-light)`} opacity="0.1" />
      <rect width={w} height={h} rx={rx} fill={`url(#${id}-sheen)`} />
      <rect width={w} height={h} rx={rx} fill={`url(#${id}-vig)`} />
    </g>
  );
}

function Die({ id, x, y, size, rotate = 0, value = 5 }: { id: string; x: number; y: number; size: number; rotate?: number; value?: number }) {
  const r = size * 0.19;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate} ${size / 2} ${size / 2})`}>
      <rect x={size * 0.1} y={size * 0.16} width={size} height={size} rx={r} fill="#000" opacity="0.45" filter={`url(#${id}-blur5)`} />
      <rect y={size * 0.055} width={size} height={size} rx={r} fill="#BDB39C" />
      <rect width={size} height={size} rx={r} fill={`url(#${id}-die)`} />
      <rect width={size} height={size} filter={`url(#${id}-paper)`} opacity="0.35" clipPath={`url(#${id}-clip-die)`} />
      <rect x="1" y="1" width={size - 2} height={size - 2} rx={r - 1} fill="none" stroke="#fff" strokeOpacity="0.9" strokeWidth="1.5" />
      <rect x="0.5" y="0.5" width={size - 1} height={size - 1} rx={r} fill="none" stroke="#8E856F" strokeOpacity="0.35" />
      {(PIPS[value] ?? []).map(([px, py]) => (
        <g key={`${px}-${py}`}>
          <circle cx={px * size} cy={py * size + 0.8} r={size * 0.092} fill="#fff" opacity="0.7" />
          <circle cx={px * size} cy={py * size} r={size * 0.09} fill={`url(#${id}-pip)`} />
        </g>
      ))}
    </g>
  );
}

function Pawn({ id, x, y, s, color }: { id: string; x: number; y: number; s: number; color: PawnColor }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={s * 0.22} cy={s * 0.94} rx={s * 0.55} ry={s * 0.16} fill="#000" opacity="0.5" filter={`url(#${id}-blur2)`} />
      <path d={`M${-s * 0.46} ${s * 0.92} Q${-s * 0.42} ${s * 0.78} ${-s * 0.2} ${s * 0.62} Q${-s * 0.1} ${s * 0.3} ${-s * 0.1} ${s * 0.12} L${s * 0.1} ${s * 0.12} Q${s * 0.1} ${s * 0.3} ${s * 0.2} ${s * 0.62} Q${s * 0.42} ${s * 0.78} ${s * 0.46} ${s * 0.92} Q0 ${s * 1.08} ${-s * 0.46} ${s * 0.92}Z`} fill={`url(#${id}-pb-${color})`} />
      <ellipse cx="0" cy={s * 0.9} rx={s * 0.46} ry={s * 0.12} fill="#000" opacity="0.18" />
      <circle cx="0" cy={-s * 0.1} r={s * 0.27} fill={`url(#${id}-ph-${color})`} />
      <ellipse cx={-s * 0.09} cy={-s * 0.2} rx={s * 0.08} ry={s * 0.05} fill="#fff" opacity="0.75" transform={`rotate(-30 ${-s * 0.09} ${-s * 0.2})`} />
    </g>
  );
}

function PlayingCard({ id, x, y, w, color, label, rotate, back = false }: { id: string; x: number; y: number; w: number; color: string; label: string; rotate: number; back?: boolean }) {
  const h = w * 1.45;
  const pad = w * 0.075;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate} ${w / 2} ${h})`}>
      <rect x={w * 0.07} y={w * 0.1} width={w} height={h} rx={w * 0.14} fill="#000" opacity="0.5" filter={`url(#${id}-blur5)`} />
      <rect width={w} height={h} rx={w * 0.14} fill="#FBF8F0" />
      <rect x={pad} y={pad} width={w - pad * 2} height={h - pad * 2} rx={w * 0.09} fill={back ? '#242824' : color} />
      {back ? (
        <>
          <rect x={pad * 2} y={pad * 2} width={w - pad * 4} height={h - pad * 4} rx={w * 0.07} fill="none" stroke="#3F6C8C" strokeWidth={w * 0.02} />
          <ellipse cx={w / 2} cy={h / 2} rx={w * 0.27} ry={h * 0.27} fill="#3F6C8C" transform={`rotate(-24 ${w / 2} ${h / 2})`} />
          <text x={w / 2} y={h / 2 + w * 0.13} textAnchor="middle" fontSize={w * 0.36} fontWeight="700" fontFamily={serif} fill="#F4F0E8">CC</text>
        </>
      ) : (
        <>
          <ellipse cx={w / 2} cy={h / 2} rx={w * 0.31} ry={h * 0.325} fill="#FBF8F0" transform={`rotate(-24 ${w / 2} ${h / 2})`} />
          <text x={w / 2} y={h / 2 + w * 0.17} textAnchor="middle" fontSize={w * (label.length > 1 ? 0.4 : 0.5)} fontWeight="700" fontFamily={serif} fill={color}>{label}</text>
          <text x={w * 0.17} y={h * 0.145} textAnchor="middle" fontSize={w * 0.19} fontWeight="700" fontFamily={serif} fill="#FBF8F0">{label}</text>
          <text x={w * 0.83} y={h * 0.915} textAnchor="middle" fontSize={w * 0.19} fontWeight="700" fontFamily={serif} fill="#FBF8F0" transform={`rotate(180 ${w * 0.83} ${h * 0.87})`}>{label}</text>
        </>
      )}
      <rect width={w} height={h} filter={`url(#${id}-paper)`} opacity="0.45" clipPath={`url(#${id}-clip-card)`} />
      <rect width={w} height={h} rx={w * 0.14} fill={`url(#${id}-sheen)`} opacity="0.9" />
      <rect x="0.5" y="0.5" width={w - 1} height={h - 1} rx={w * 0.14} fill="none" stroke="#000" strokeOpacity="0.18" />
    </g>
  );
}

function LetterTile({ id, x, y, size, letter, points, rotate = 0 }: { id: string; x: number; y: number; size: number; letter: string; points?: number; rotate?: number }) {
  const r = size * 0.14;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate} ${size / 2} ${size / 2})`}>
      <rect x={size * 0.08} y={size * 0.16} width={size} height={size} rx={r} fill="#000" opacity="0.5" filter={`url(#${id}-blur5)`} />
      <rect y={size * 0.1} width={size} height={size} rx={r} fill="#BFA46A" />
      <rect width={size} height={size} rx={r} fill={`url(#${id}-maple)`} />
      <rect width={size} height={size} filter={`url(#${id}-grain)`} opacity="0.5" clipPath={`url(#${id}-clip-tile)`} />
      <rect x="1" y="1" width={size - 2} height={size - 2} rx={r - 1} fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.4" />
      <text x={size / 2} y={size * 0.69 + 1} textAnchor="middle" fontSize={size * 0.6} fontWeight="700" fontFamily={serif} fill="#fff" opacity="0.65">{letter}</text>
      <text x={size / 2} y={size * 0.69} textAnchor="middle" fontSize={size * 0.6} fontWeight="700" fontFamily={serif} fill="#2A2620">{letter}</text>
      {points != null && <text x={size * 0.84} y={size * 0.86} textAnchor="end" fontSize={size * 0.2} fontWeight="600" fontFamily={sans} fill="#2A2620">{points}</text>}
    </g>
  );
}

const LUDO_ARMS = (r: number, c: number) => (r >= 6 && r <= 8) !== (c >= 6 && c <= 8) && !(r >= 6 && r <= 8 && c >= 6 && c <= 8);
const LUDO_COLOURED: Record<string, string> = { '7-1': P.red, '7-2': P.red, '7-3': P.red, '7-4': P.red, '7-5': P.red, '6-1': P.red, '1-7': P.green, '2-7': P.green, '3-7': P.green, '4-7': P.green, '5-7': P.green, '1-8': P.green, '7-13': P.yellow, '7-12': P.yellow, '7-11': P.yellow, '7-10': P.yellow, '7-9': P.yellow, '8-13': P.yellow, '13-7': P.blue, '12-7': P.blue, '11-7': P.blue, '10-7': P.blue, '9-7': P.blue, '13-6': P.blue };

function LudoBoard({ id, x, y, size, rotate = 0 }: { id: string; x: number; y: number; size: number; rotate?: number }) {
  const c = size / 15;
  const m = c * 0.7;
  const yards: Array<[number, number, string]> = [[0, 0, P.red], [9 * c, 0, P.green], [9 * c, 9 * c, P.yellow], [0, 9 * c, P.blue]];
  const cells: Array<[number, number]> = [];
  for (let r = 0; r < 15; r++) for (let q = 0; q < 15; q++) if (LUDO_ARMS(r, q)) cells.push([r, q]);
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate} ${size / 2} ${size / 2})`}>
      <rect x={-m + size * 0.025} y={-m + size * 0.045} width={size + m * 2} height={size + m * 2} rx={c * 1.2} fill="#000" opacity="0.55" filter={`url(#${id}-blur5)`} />
      <rect x={-m} y={-m} width={size + m * 2} height={size + m * 2} rx={c * 1.2} fill={`url(#${id}-frame)`} />
      <rect x={-m + 1} y={-m + 1} width={size + m * 2 - 2} height={size + m * 2 - 2} rx={c * 1.2 - 1} fill="none" stroke="#fff" strokeOpacity="0.22" />
      <rect width={size} height={size} rx={c * 0.35} fill={`url(#${id}-board)`} />
      <rect width={size} height={size} filter={`url(#${id}-paper)`} opacity="0.5" />
      {yards.map(([yx, yy, col]) => (
        <g key={col}>
          <rect x={yx} y={yy} width={c * 6} height={c * 6} fill={col} />
          <rect x={yx + c} y={yy + c} width={c * 4} height={c * 4} rx={c * 0.5} fill="#FBF7EC" />
          {[[2, 2], [4, 2], [2, 4], [4, 4]].map(([dx, dy]) => (
            <g key={`${dx}${dy}`}>
              <circle cx={yx + dx * c} cy={yy + dy * c} r={c * 0.62} fill={darken(col, 0.12)} />
              <circle cx={yx + dx * c} cy={yy + dy * c} r={c * 0.5} fill={col} />
            </g>
          ))}
        </g>
      ))}
      {cells.map(([r, q]) => <rect key={`${r}-${q}`} x={q * c} y={r * c} width={c} height={c} fill={LUDO_COLOURED[`${r}-${q}`] ?? '#FBF7EC'} stroke="#6E6A5C" strokeOpacity="0.55" strokeWidth={Math.max(0.5, c * 0.04)} />)}
      <path d={`M${6 * c} ${6 * c}L${7.5 * c} ${7.5 * c}L${6 * c} ${9 * c}Z`} fill={P.red} />
      <path d={`M${6 * c} ${6 * c}L${7.5 * c} ${7.5 * c}L${9 * c} ${6 * c}Z`} fill={P.green} />
      <path d={`M${9 * c} ${6 * c}L${7.5 * c} ${7.5 * c}L${9 * c} ${9 * c}Z`} fill={P.yellow} />
      <path d={`M${6 * c} ${9 * c}L${7.5 * c} ${7.5 * c}L${9 * c} ${9 * c}Z`} fill={P.blue} />
      <rect x={6 * c} y={6 * c} width={3 * c} height={3 * c} fill="none" stroke="#3F4A42" strokeOpacity="0.5" strokeWidth={Math.max(0.5, c * 0.05)} />
      <rect width={size} height={size} rx={c * 0.35} fill={`url(#${id}-sheen)`} />
    </g>
  );
}

const FELT = { ludo: '#2F4A3B', word: '#2B3C4A', cards: '#33383A', table: '#2E4538' };

/** Rendered table-top covers, one per game. */
export function GameCover({ game, className }: { game: GameType; className?: string }) {
  const id = `gc-${game}`;
  const common = { viewBox: '0 0 320 200', className, preserveAspectRatio: 'xMidYMid slice' as const, role: 'img' as const };
  if (game === 'ludo')
    return (
      <svg {...common} aria-label="Ludo board with pawns and a die on a felt table">
        <Defs id={id} />
        <Felt id={id} w={320} h={200} base={FELT.ludo} />
        <LudoBoard id={id} x={44} y={24} size={150} rotate={-8} />
        <Pawn id={id} x={104} y={76} s={22} color="red" />
        <Pawn id={id} x={134} y={118} s={22} color="blue" />
        <Die id={id} x={222} y={88} size={54} rotate={14} value={5} />
        <Pawn id={id} x={254} y={46} s={24} color="green" />
      </svg>
    );
  if (game === 'word-battle')
    return (
      <svg {...common} aria-label="Word Battle letter tiles on a felt table">
        <Defs id={id} />
        <Felt id={id} w={320} h={200} base={FELT.word} />
        {[['W', 4], ['O', 1], ['R', 1], ['D', 2]].map(([ch, pts], i) => (
          <LetterTile key={ch as string} id={id} x={42 + i * 58} y={50 + (i % 2 ? 9 : 0)} size={50} letter={ch as string} points={pts as number} rotate={[-5, 3, -2, 6][i]} />
        ))}
        {[['G', 2], ['O', 1], ['!', 0]].map(([ch, pts], i) => (
          <LetterTile key={`${ch}${i}`} id={id} x={92 + i * 48} y={126 + (i % 2 ? -4 : 3)} size={40} letter={ch as string} points={pts ? (pts as number) : undefined} rotate={[4, -4, 5][i]} />
        ))}
      </svg>
    );
  return (
    <svg {...common} aria-label="Color Clash cards fanned on a felt table">
      <Defs id={id} />
      <Felt id={id} w={320} h={200} base={FELT.cards} />
      <PlayingCard id={id} x={26} y={58} w={56} color={P.charcoal} label="" rotate={-6} back />
      <PlayingCard id={id} x={90} y={42} w={68} color={P.lake} label="7" rotate={-22} />
      <PlayingCard id={id} x={128} y={34} w={68} color={P.honey} label="+2" rotate={-7} />
      <PlayingCard id={id} x={168} y={34} w={68} color={P.clay} label="4" rotate={9} />
      <PlayingCard id={id} x={206} y={44} w={68} color={P.moss} label="0" rotate={24} />
    </svg>
  );
}

/** Hero scene: one felt table, all three games. */
export function TableArt({ className }: { className?: string }) {
  const id = 'table-art';
  return (
    <svg viewBox="0 0 560 460" className={className} role="img" aria-label="A felt game table set with a Ludo board, dice, a hand of Color Clash cards and Word Battle letter tiles">
      <Defs id={id} />
      <rect x="6" y="14" width="548" height="436" rx="40" fill="#000" opacity="0.35" filter={`url(#${id}-blur5)`} />
      <g transform="translate(10 10)">
        <Felt id={id} w={540} h={436} base={FELT.table} rx={36} />
        <rect x="1" y="1" width="538" height="434" rx="35" fill="none" stroke="#fff" strokeOpacity="0.1" />
      </g>
      <LudoBoard id={id} x={58} y={64} size={250} rotate={-6} />
      <Pawn id={id} x={128} y={150} s={30} color="red" />
      <Pawn id={id} x={226} y={106} s={30} color="green" />
      <Pawn id={id} x={238} y={236} s={30} color="yellow" />
      <Pawn id={id} x={142} y={248} s={30} color="blue" />
      <Die id={id} x={330} y={66} size={58} rotate={14} value={5} />
      <Die id={id} x={398} y={112} size={46} rotate={-18} value={3} />
      <PlayingCard id={id} x={340} y={178} w={74} color={P.lake} label="7" rotate={-20} />
      <PlayingCard id={id} x={380} y={170} w={74} color={P.clay} label="4" rotate={-4} />
      <PlayingCard id={id} x={418} y={176} w={74} color={P.honey} label="+2" rotate={13} />
      {[['P', 3], ['L', 1], ['A', 1], ['Y', 4]].map(([ch, pts], i) => (
        <LetterTile key={ch as string} id={id} x={84 + i * 54} y={352 + (i % 2 ? 5 : 0)} size={46} letter={ch as string} points={pts as number} rotate={[-5, 3, -2, 6][i]} />
      ))}
      <PlayingCard id={id} x={348} y={336} w={52} color={P.charcoal} label="" rotate={8} back />
    </svg>
  );
}

/* ---- Reusable rendered pieces for the in-game screens ---- */

/** Shared gradients and filters for every piece below; render once per screen, near the top of the tree. */
export function PieceDefs({ id }: { id: string }) {
  return (
    <svg width="0" height="0" aria-hidden className="pointer-events-none absolute">
      <Defs id={id} />
    </svg>
  );
}

/** A felt table top that fills its (positioned) parent. */
export function FeltSurface({ tone = 'ludo', className }: { tone?: keyof typeof FELT; className?: string }) {
  const id = `fs-${tone}`;
  return (
    <svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <Defs id={id} />
      <Felt id={id} w={400} h={400} base={FELT[tone]} />
    </svg>
  );
}

/** A die face; `value` 0 shows a blank face. Needs `<PieceDefs id>` somewhere on the page. */
export function DieFace({ id, value, size = 72 }: { id: string; value: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-6 -4 76 76" aria-hidden overflow="visible">
      <Die id={id} x={4} y={2} size={56} value={value} rotate={value ? 0 : 0} />
    </svg>
  );
}

/** A glossy plastic pawn. Needs `<PieceDefs id>` somewhere on the page. */
export function PawnIcon({ id, color, className }: { id: string; color: 0 | 1 | 2 | 3; className?: string }) {
  const names = ['red', 'green', 'yellow', 'blue'] as const;
  return (
    <svg viewBox="-34 -26 84 90" className={className} overflow="visible" aria-hidden>
      <Pawn id={id} x={0} y={0} s={60} color={names[color]} />
    </svg>
  );
}
