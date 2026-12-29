/** Shared constants and contracts used by server, web and (mirrored in Dart) mobile. */

/** The one place the product name lives. */
export const BRAND = {
  name: 'GameHub',
  wordmark: 'GAMEHUB',
  tagline: 'Good Games. Great Company.',
  description: 'Bring your friends together, challenge your skills, and enjoy your favorite games — anytime, anywhere.',
} as const;

export const GAME_TYPES = ['ludo', 'word-battle', 'color-clash'] as const;
export type GameType = (typeof GAME_TYPES)[number];

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface GameCatalogEntry {
  id: GameType;
  name: string;
  tagline: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  duration: string;
  accent: string;
  modes: Array<'ai' | 'online' | 'friends'>;
  howToPlay: string[];
}

export const GAME_CATALOG: GameCatalogEntry[] = [
  {
    id: 'ludo',
    name: 'Ludo',
    tagline: 'Race four tokens home',
    description:
      'The classic race around the board. Roll a six to launch, capture rivals on open cells, shelter on safe stars and bring all four tokens home first.',
    minPlayers: 2,
    maxPlayers: 4,
    duration: '10–20 min',
    accent: '#B8443E',
    modes: ['ai', 'online', 'friends'],
    howToPlay: [
      'Roll a 6 to move a token out of your yard onto your start cell.',
      'Move a token forward by exactly the number rolled.',
      'Land on an opponent on an open cell to send them back to their yard.',
      'Start cells and star cells are safe — nobody can be captured there.',
      'A 6, a capture, or bringing a token home earns an extra roll.',
      'First player to bring all four tokens home wins.',
    ],
  },
  {
    id: 'word-battle',
    name: 'Word Battle',
    tagline: 'Fastest mind wins the round',
    description:
      'A rapid-fire vocabulary duel. Decode clues, unscramble tiles, fill missing letters and beat the clock across multiple rounds.',
    minPlayers: 2,
    maxPlayers: 4,
    duration: '4–8 min',
    accent: '#24372E',
    modes: ['ai', 'online', 'friends'],
    howToPlay: [
      'Each round shows one challenge: clues, a scramble, missing letters or a definition.',
      'Type the hidden word before the timer runs out.',
      'Faster correct answers earn more points; streaks add a bonus.',
      'Stuck? Reveal a letter with a hint — it costs part of the round score.',
      'Highest total after the final round wins.',
    ],
  },
  {
    id: 'color-clash',
    name: 'Color Clash',
    tagline: 'Match, stack and shed your hand',
    description:
      'A fast shedding card game. Match the top card by color or symbol, drop action cards at the right moment and be first to empty your hand.',
    minPlayers: 2,
    maxPlayers: 4,
    duration: '5–12 min',
    accent: '#3B6E8F',
    modes: ['ai', 'online', 'friends'],
    howToPlay: [
      'Play a card matching the top card by color or by symbol.',
      'Skip, Reverse and Draw Two change the flow of play.',
      'Wild cards let you choose the next color; Wild Draw Four also makes the next player draw four.',
      'No playable card? Draw one — you may play it if it fits.',
      'Call “Last card!” when you are down to one, or risk a two-card penalty.',
      'First player with an empty hand wins the round.',
    ],
  },
];

export const AVATARS = ['fox', 'owl', 'cat', 'panda', 'robot', 'rocket', 'ghost', 'dragon', 'octopus', 'unicorn', 'alien', 'tiger'] as const;
export type AvatarId = (typeof AVATARS)[number];
/** Avatar ids are historical; each one is drawn as an original GameHub game-piece emblem with this name. */
export const AVATAR_LABELS: Record<AvatarId, string> = {
  fox: 'Pawn', owl: 'Die', cat: 'Star', panda: 'Crown', robot: 'Rook', rocket: 'Arrow', ghost: 'Moon', dragon: 'Flame', octopus: 'Wave', unicorn: 'Diamond', alien: 'Leaf', tiger: 'Sun',
};

/** Preset one-tap chat lines (sent by id, so they are always safe). */
export const QUICK_CHAT = ['Good luck!', 'Nice move!', 'Well played', 'Oops…', 'Thanks!', 'So close!', 'One more?', 'Good game'] as const;
/** Reaction ids; each client draws its own icon. */
export const REACTIONS = ['clap', 'laugh', 'wow', 'think', 'sad', 'heart'] as const;
export type ReactionId = (typeof REACTIONS)[number];
export const REPORT_REASONS = ['abusive-chat', 'cheating', 'harassment', 'inappropriate-name', 'other'] as const;

export interface ChatMessage {
  id: string;
  seat: number | null;
  userId: string | null;
  name: string;
  kind: 'text' | 'quick' | 'system';
  text: string;
  at: number;
}

export interface DailyChallengeDef {
  id: string;
  title: string;
  description: string;
  goal: number;
  xp: number;
  kind: 'play' | 'win' | 'words';
  game?: GameType;
}
export const DAILY_CHALLENGE_POOL: DailyChallengeDef[] = [
  { id: 'win-ludo', title: 'Home run', description: 'Win one Ludo match.', goal: 1, xp: 60, kind: 'win', game: 'ludo' },
  { id: 'play-ludo', title: 'Roll call', description: 'Finish two Ludo matches.', goal: 2, xp: 40, kind: 'play', game: 'ludo' },
  { id: 'words-3', title: 'Sharp tongue', description: 'Solve three word challenges.', goal: 3, xp: 40, kind: 'words' },
  { id: 'words-6', title: 'Wordsmith\u2019s day', description: 'Solve six word challenges.', goal: 6, xp: 70, kind: 'words' },
  { id: 'win-word', title: 'Last word', description: 'Win one Word Battle match.', goal: 1, xp: 60, kind: 'win', game: 'word-battle' },
  { id: 'play-clash', title: 'Deal me in', description: 'Play one Color Clash match.', goal: 1, xp: 30, kind: 'play', game: 'color-clash' },
  { id: 'win-clash', title: 'Clean hands', description: 'Win one Color Clash match.', goal: 1, xp: 60, kind: 'win', game: 'color-clash' },
  { id: 'play-3', title: 'Regular', description: 'Finish three matches of any game.', goal: 3, xp: 50, kind: 'play' },
  { id: 'win-any', title: 'Winner\u2019s circle', description: 'Win a match of any game.', goal: 1, xp: 50, kind: 'win' },
];
/** UTC day key, e.g. 2026-12-21. */
export const dayKey = (d: Date = new Date()) => d.toISOString().slice(0, 10);
/** Three challenges per day, the same for everyone, chosen deterministically from the date. */
export function dailyChallenges(day: string = dayKey()): DailyChallengeDef[] {
  let h = 2166136261;
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const pool = DAILY_CHALLENGE_POOL.slice();
  const out: DailyChallengeDef[] = [];
  while (out.length < 3) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    const pick = pool.splice(h % pool.length, 1)[0]!;
    // one challenge per game per day keeps the set varied
    if (out.some((o) => o.kind === pick.kind && o.game === pick.game)) continue;
    out.push(pick);
  }
  return out;
}

/** XP → level curve shared by all clients. */
export function levelForXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
}
export function xpForLevel(level: number): number {
  return (level - 1) * (level - 1) * 100;
}

// ---------------------------------------------------------------- socket contract

/** Client → server events. Every event takes one payload and an ack callback `(res: Ack) => void`. */
export const C2S = {
  ROOM_CREATE: 'create_room',
  ROOM_JOIN: 'join_room',
  ROOM_LEAVE: 'leave_room',
  ROOM_READY: 'player_ready',
  ROOM_ADD_AI: 'add_ai',
  ROOM_KICK: 'kick_seat',
  ROOM_SETTINGS: 'update_settings',
  ROOM_START: 'start_game',
  ROOM_SYNC: 'sync_room',
  ROOM_INVITE: 'invite_friend',
  ROOM_END: 'end_match',
  ROOM_LOBBY: 'return_to_lobby',
  CHAT_SEND: 'chat_send',
  CHAT_QUICK: 'chat_quick',
  REACTION: 'reaction_send',
  GAME_ACTION: 'make_move',
  ROLL_DICE: 'roll_dice',
  PLAY_CARD: 'play_card',
  SUBMIT_ANSWER: 'submit_answer',
  REMATCH: 'rematch_request',
  QUEUE_JOIN: 'queue_join',
  QUEUE_LEAVE: 'queue_leave',
} as const;

/** Server → client events. */
export const S2C = {
  ROOM_STATE: 'room_state',
  ROOM_CLOSED: 'room_closed',
  GAME_STATE: 'game_state_update',
  GAME_FINISHED: 'game_finished',
  PLAYER_DISCONNECTED: 'player_disconnected',
  PLAYER_RECONNECTED: 'player_reconnected',
  MATCH_FOUND: 'match_found',
  QUEUE_STATUS: 'queue_status',
  INVITE: 'invite_received',
  PRESENCE: 'presence_update',
  CHAT: 'chat_message',
  CHAT_HISTORY: 'chat_history',
  REACTION: 'reaction',
  FRIENDS_CHANGED: 'friends_changed',
} as const;

export type Ack<T = unknown> = { ok: true; data?: T } | { ok: false; error: string; code?: string };

export type RoomStatus = 'lobby' | 'playing' | 'finished';
export type RoomVisibility = 'private' | 'public';

export interface RoomSeatView {
  seat: number;
  userId: string | null;
  name: string;
  avatar: string;
  isAI: boolean;
  difficulty?: Difficulty;
  ready: boolean;
  connected: boolean;
  /** True while a disconnected human's seat is temporarily played by the server. */
  autopilot: boolean;
  isHost: boolean;
}

export interface RoomView {
  code: string;
  gameType: GameType;
  status: RoomStatus;
  visibility: RoomVisibility;
  hostId: string;
  maxPlayers: number;
  settings: Record<string, unknown>;
  seats: RoomSeatView[];
  yourSeat: number | null;
  rematchVotes: number[];
}

export interface GameStatePayload<V = unknown> {
  code: string;
  gameType: GameType;
  version: number;
  serverTime: number;
  view: V;
  events: Array<{ type: string; [k: string]: unknown }>;
}

export interface GameFinishedPayload {
  code: string;
  gameType: GameType;
  winnerSeat: number | null;
  ranking: number[];
  scores: Record<number, number>;
  rewards: Record<number, { xp: number; points: number; newAchievements: string[]; challengesCompleted?: string[]; ratingDelta?: number }>;
}

export const LIMITS = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 20,
  PASSWORD_MIN: 8,
  ROOM_CODE_LENGTH: 6,
  RECONNECT_GRACE_MS: 45_000,
  LOBBY_DISCONNECT_MS: 60_000,
  ABANDON_MS: 5 * 60_000,
  FINISHED_ROOM_TTL_MS: 10 * 60_000,
} as const;
