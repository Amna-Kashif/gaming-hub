import { relations, sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    username: text('username').notNull(),
    /** Lower-cased username; uniqueness is case-insensitive. */
    usernameLower: text('username_lower').notNull(),
    email: text('email'),
    passwordHash: text('password_hash'),
    googleSub: text('google_sub'),
    avatarUrl: text('avatar_url').notNull().default('preset:fox'),
    isGuest: boolean('is_guest').notNull().default(false),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('users_username_lower_key').on(t.usernameLower),
    uniqueIndex('users_email_key').on(t.email),
    uniqueIndex('users_google_sub_key').on(t.googleSub),
  ],
);

export const userProfiles = pgTable('user_profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  level: integer('level').notNull().default(1),
  totalGames: integer('total_games').notNull().default(0),
  totalWins: integer('total_wins').notNull().default(0),
  totalLosses: integer('total_losses').notNull().default(0),
  experiencePoints: integer('experience_points').notNull().default(0),
  /** Elo-style skill rating; moves only on ranked (public matchmaking) results. */
  rating: integer('rating').notNull().default(1000),
  winStreak: integer('win_streak').notNull().default(0),
  bestStreak: integer('best_streak').notNull().default(0),
});

/** Privacy and preference switches. A missing row means defaults. */
export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  chatEnabled: boolean('chat_enabled').notNull().default(true),
  friendRequests: text('friend_requests', { enum: ['everyone', 'nobody'] }).notNull().default('everyone'),
  gameInvites: text('game_invites', { enum: ['friends', 'nobody'] }).notNull().default('friends'),
  showOnline: boolean('show_online').notNull().default(true),
  favoriteGames: jsonb('favorite_games').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const blocks = pgTable(
  'blocks',
  {
    blockerId: uuid('blocker_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index('blocks_blocked_idx').on(t.blockedId)],
);

/** Player reports for moderators. Never exposed through the public API. */
export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reporterId: uuid('reporter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    reportedId: uuid('reported_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    details: text('details'),
    roomCode: text('room_code'),
    /** Recent chat lines from the room at the time of the report, captured server-side. */
    evidence: jsonb('evidence'),
    status: text('status', { enum: ['open', 'reviewed', 'dismissed'] }).notNull().default('open'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('reports_reported_idx').on(t.reportedId), index('reports_status_idx').on(t.status)],
);

export const dailyProgress = pgTable(
  'daily_progress',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** UTC day, YYYY-MM-DD. */
    day: text('day').notNull(),
    challengeId: text('challenge_id').notNull(),
    progress: integer('progress').notNull().default(0),
    completedAt: ts('completed_at'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day, t.challengeId] })],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the bearer token; the raw token is never stored. */
    tokenHash: text('token_hash').notNull(),
    userAgent: text('user_agent'),
    createdAt: ts('created_at').notNull().defaultNow(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
  },
  (t) => [uniqueIndex('sessions_token_hash_key').on(t.tokenHash), index('sessions_user_idx').on(t.userId)],
);

export const friends = pgTable(
  'friends',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requesterId: uuid('requester_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    receiverId: uuid('receiver_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['pending', 'accepted'] }).notNull().default('pending'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('friends_pair_key').on(t.requesterId, t.receiverId), index('friends_receiver_idx').on(t.receiverId)],
);

export const gameRooms = pgTable(
  'game_rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomCode: text('room_code').notNull(),
    gameType: text('game_type').notNull(),
    hostId: uuid('host_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    roomStatus: text('room_status', { enum: ['lobby', 'playing', 'finished', 'closed'] }).notNull().default('lobby'),
    visibility: text('visibility', { enum: ['private', 'public'] }).notNull().default('private'),
    maxPlayers: integer('max_players').notNull(),
    settings: jsonb('settings').notNull().default({}),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('game_rooms_code_key').on(t.roomCode), index('game_rooms_status_idx').on(t.roomStatus)],
);

export const roomPlayers = pgTable(
  'room_players',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomId: uuid('room_id').notNull().references(() => gameRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    seat: integer('seat').notNull(),
    playerType: text('player_type', { enum: ['human', 'ai'] }).notNull().default('human'),
    aiDifficulty: text('ai_difficulty'),
    displayName: text('display_name').notNull(),
    playerStatus: text('player_status', { enum: ['joined', 'ready', 'left'] }).notNull().default('joined'),
    joinedAt: ts('joined_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('room_players_seat_key').on(t.roomId, t.seat), index('room_players_user_idx').on(t.userId)],
);

/**
 * Authoritative in-progress game state, written by the realtime server so a match survives
 * a restart. Contains hidden information (hands, answers) — never exposed through any API.
 */
export const gameSnapshots = pgTable('game_snapshots', {
  roomId: uuid('room_id').primaryKey().references(() => gameRooms.id, { onDelete: 'cascade' }),
  matchId: uuid('match_id'),
  state: jsonb('state').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const matches = pgTable(
  'matches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameType: text('game_type').notNull(),
    roomId: uuid('room_id').references(() => gameRooms.id, { onDelete: 'set null' }),
    status: text('status', { enum: ['active', 'finished', 'abandoned'] }).notNull().default('active'),
    /** Only public-matchmaking games between humans award leaderboard points. */
    ranked: boolean('ranked').notNull().default(false),
    startedAt: ts('started_at').notNull().defaultNow(),
    finishedAt: ts('finished_at'),
    winnerId: uuid('winner_id').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [index('matches_finished_idx').on(t.finishedAt), index('matches_game_idx').on(t.gameType)],
);

export const matchPlayers = pgTable(
  'match_players',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    seat: integer('seat').notNull(),
    playerType: text('player_type', { enum: ['human', 'ai'] }).notNull(),
    displayName: text('display_name').notNull(),
    finalScore: integer('final_score').notNull().default(0),
    placement: integer('placement').notNull().default(0),
    result: text('result', { enum: ['win', 'loss'] }).notNull(),
    points: integer('points').notNull().default(0),
    xp: integer('xp').notNull().default(0),
  },
  (t) => [uniqueIndex('match_players_seat_key').on(t.matchId, t.seat), index('match_players_user_idx').on(t.userId)],
);

export const achievements = pgTable('achievements', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  icon: text('icon').notNull(),
  requirements: jsonb('requirements').notNull(),
});

export const userAchievements = pgTable(
  'user_achievements',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    achievementId: text('achievement_id').notNull().references(() => achievements.id, { onDelete: 'cascade' }),
    unlockedAt: ts('unlocked_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementId] })],
);

export const gameStatistics = pgTable(
  'game_statistics',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    gameType: text('game_type').notNull(),
    gamesPlayed: integer('games_played').notNull().default(0),
    wins: integer('wins').notNull().default(0),
    losses: integer('losses').notNull().default(0),
  },
  (t) => [uniqueIndex('game_statistics_user_game_key').on(t.userId, t.gameType)],
);

export const wordBank = pgTable(
  'word_bank',
  {
    id: serial('id').primaryKey(),
    word: text('word').notNull(),
    definition: text('definition').notNull(),
    clues: jsonb('clues').$type<string[]>().notNull(),
    category: text('category').notNull(),
    difficulty: text('difficulty', { enum: ['easy', 'medium', 'hard'] }).notNull(),
    acceptedAnswers: jsonb('accepted_answers').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  },
  (t) => [uniqueIndex('word_bank_word_key').on(t.word), index('word_bank_difficulty_idx').on(t.difficulty)],
);

export const roomInvites = pgTable(
  'room_invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomCode: text('room_code').notNull(),
    gameType: text('game_type').notNull(),
    fromUserId: uuid('from_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    toUserId: uuid('to_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['pending', 'accepted', 'declined', 'expired'] }).notNull().default('pending'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('room_invites_to_idx').on(t.toUserId, t.status)],
);

export const usersRelations = relations(users, ({ one }) => ({
  profile: one(userProfiles, { fields: [users.id], references: [userProfiles.userId] }),
}));
