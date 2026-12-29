/** Request contracts shared by the server (enforced) and the web client (pre-validation). */
import { z } from 'zod';
import { AVATARS, DIFFICULTIES, GAME_TYPES, LIMITS, QUICK_CHAT, REACTIONS, REPORT_REASONS } from '@playverse/shared';

export const usernameSchema = z
  .string()
  .trim()
  .min(LIMITS.USERNAME_MIN, `Username must be at least ${LIMITS.USERNAME_MIN} characters`)
  .max(LIMITS.USERNAME_MAX, `Username must be at most ${LIMITS.USERNAME_MAX} characters`)
  .regex(/^[A-Za-z0-9_]+$/, 'Use letters, numbers and underscores only');

export const passwordSchema = z.string().min(LIMITS.PASSWORD_MIN, `Password must be at least ${LIMITS.PASSWORD_MIN} characters`).max(128);
export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);
export const avatarSchema = z.enum(AVATARS).transform((a) => `preset:${a}`);

export const registerSchema = z.object({ username: usernameSchema, email: emailSchema, password: passwordSchema });
export const loginSchema = z.object({ identifier: z.string().trim().min(1).max(254), password: z.string().min(1).max(128) });
export const googleSchema = z.object({ idToken: z.string().min(20).max(4096) });
export const guestSchema = z.object({ username: usernameSchema.optional() });
export const profileUpdateSchema = z.object({ username: usernameSchema.optional(), avatar: avatarSchema.optional() }).refine((v) => v.username || v.avatar, 'Nothing to update');
export const passwordChangeSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });
export const upgradeGuestSchema = z.object({ email: emailSchema, password: passwordSchema });

export const uuidSchema = z.string().uuid();
export const gameTypeSchema = z.enum(GAME_TYPES);
export const difficultySchema = z.enum(DIFFICULTIES);
export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[A-HJ-NP-Z2-9]{${LIMITS.ROOM_CODE_LENGTH}}$`), 'Invalid room code');
export const settingsSchema = z.record(z.union([z.string().max(32), z.number(), z.boolean()])).refine((r) => Object.keys(r).length <= 16);

export const createRoomSchema = z.object({
  gameType: gameTypeSchema,
  maxPlayers: z.number().int().min(2).max(4),
  settings: settingsSchema.optional(),
  /** AI opponents to seat immediately (Play vs AI). */
  ai: z.array(difficultySchema).max(3).optional(),
  /** Start as soon as the room is created (requires enough AI seats). */
  autoStart: z.boolean().optional(),
});
export const joinRoomSchema = z.object({ code: roomCodeSchema });
export const readySchema = z.object({ ready: z.boolean() });
export const addAiSchema = z.object({ difficulty: difficultySchema });
export const kickSchema = z.object({ seat: z.number().int().min(0).max(3) });
export const updateSettingsSchema = z.object({ settings: settingsSchema.optional(), maxPlayers: z.number().int().min(2).max(4).optional() });
export const inviteSchema = z.object({ userId: uuidSchema });
export const queueSchema = z.object({
  gameType: gameTypeSchema,
  players: z.number().int().min(2).max(4),
  /** 'similar' only seats you with players near your rating (the window widens while you wait). */
  skill: z.enum(['any', 'similar']).default('any'),
});
export const chatSchema = z.object({ text: z.string().trim().min(1).max(200) });
export const quickChatSchema = z.object({ id: z.number().int().min(0).max(QUICK_CHAT.length - 1) });
export const reactionSchema = z.object({ emote: z.enum(REACTIONS) });
export const reportSchema = z.object({ userId: uuidSchema, reason: z.enum(REPORT_REASONS), details: z.string().trim().max(500).optional(), roomCode: z.string().max(8).optional() });
export const userSettingsSchema = z
  .object({
    chatEnabled: z.boolean(),
    friendRequests: z.enum(['everyone', 'nobody']),
    gameInvites: z.enum(['friends', 'nobody']),
    showOnline: z.boolean(),
    favoriteGames: z.array(gameTypeSchema).max(GAME_TYPES.length),
  })
  .partial();
/** `seq` must increase with every action a client sends in a match; replays are rejected. */
export const actionSchema = z.object({ action: z.object({ type: z.string().max(24) }).passthrough(), seq: z.number().int().min(1) });

export const leaderboardQuerySchema = z.object({
  period: z.enum(['all', 'weekly', 'monthly']).default('all'),
  game: gameTypeSchema.optional(),
  mode: z.enum(['ranked', 'casual']).default('ranked'),
});
export const searchQuerySchema = z.object({ q: z.string().trim().min(2).max(20) });

export { z };
