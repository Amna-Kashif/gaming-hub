import type { Socket } from 'socket.io';
import { C2S, S2C } from '@playverse/shared';
import {
  actionSchema, addAiSchema, chatSchema, createRoomSchema, quickChatSchema, reactionSchema, inviteSchema, joinRoomSchema, kickSchema, queueSchema, readySchema, updateSettingsSchema, z,
} from '@playverse/validation';
import { type AuthUser, authenticate } from '../auth';
import type { Ctx } from '../context';
import { friendIds } from '../routes/social';
import { type Member, RoomError } from './roomManager';

const seqOnly = z.object({ seq: z.number().int().min(1) });
const playCardSchema = seqOnly.extend({ cardId: z.number().int(), color: z.string().max(12).optional(), declare: z.boolean().optional() });
const answerSchema = seqOnly.extend({ text: z.string().max(64) });

export function attachSockets(ctx: Ctx) {
  const { io, db, rooms, presence } = ctx;

  io.use(async (socket, next) => {
    try {
      const user = await authenticate(db, socket.handshake.auth?.token);
      if (!user) return next(new Error('UNAUTHENTICATED'));
      socket.data.user = user;
      next();
    } catch {
      next(new Error('SERVER_ERROR'));
    }
  });

  async function broadcastPresence(userId: string, online: boolean) {
    try {
      for (const id of await friendIds(db, userId)) if (presence.isOnline(id)) io.to(`u:${id}`).emit(S2C.PRESENCE, { userId, online });
    } catch (e) {
      console.error('presence broadcast failed', e);
    }
  }

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as AuthUser;
    const member: Member = { id: user.id, username: user.username, avatar: user.avatar };
    socket.join(`u:${user.id}`);
    socket.join(`sess:${user.sessionId}`);
    if (presence.add(user.id)) void broadcastPresence(user.id, true);
    rooms.onConnect(user.id);
    void rooms.refreshSocial(user.id).then(() => rooms.sync(user.id, socket));

    // Token bucket: 40 events burst, refilling 10/s. Protects the game loop from floods.
    let tokens = 40;
    let last = Date.now();
    const allow = () => {
      const now = Date.now();
      tokens = Math.min(40, tokens + ((now - last) / 1000) * 10);
      last = now;
      if (tokens < 1) return !ctx.config.rateLimit;
      tokens -= 1;
      return true;
    };

    function on<T>(event: string, schema: z.ZodType<T, any, any> | null, handler: (data: T) => unknown) {
      socket.on(event, async (payload: unknown, ack?: (res: unknown) => void) => {
        const reply = typeof ack === 'function' ? ack : typeof payload === 'function' ? (payload as (res: unknown) => void) : () => {};
        if (!allow()) return reply({ ok: false, error: 'Slow down', code: 'RATE_LIMITED' });
        try {
          const data = schema ? schema.parse(typeof payload === 'function' ? {} : payload ?? {}) : (undefined as T);
          reply({ ok: true, data: (await handler(data)) ?? undefined });
        } catch (e) {
          if (e instanceof RoomError) reply({ ok: false, error: e.message, code: e.code, data: e.data });
          else if (e instanceof z.ZodError) reply({ ok: false, error: e.issues[0]?.message ?? 'Invalid request', code: 'BAD_REQUEST' });
          else {
            console.error(`socket ${event} failed`, e);
            reply({ ok: false, error: 'Something went wrong', code: 'SERVER_ERROR' });
          }
        }
      });
    }

    on(C2S.ROOM_CREATE, createRoomSchema, (d) => rooms.create(member, d));
    on(C2S.ROOM_JOIN, joinRoomSchema, (d) => rooms.join(member, d.code));
    on(C2S.ROOM_LEAVE, null, () => rooms.leave(user.id));
    on(C2S.ROOM_READY, readySchema, (d) => rooms.setReady(user.id, d.ready));
    on(C2S.ROOM_ADD_AI, addAiSchema, (d) => rooms.addAI(user.id, d.difficulty));
    on(C2S.ROOM_KICK, kickSchema, (d) => rooms.kick(user.id, d.seat));
    on(C2S.ROOM_SETTINGS, updateSettingsSchema, (d) => rooms.updateSettings(user.id, d));
    on(C2S.ROOM_START, null, () => rooms.start(user.id));
    on(C2S.ROOM_SYNC, null, () => rooms.sync(user.id, socket));
    on(C2S.ROOM_INVITE, inviteSchema, (d) => rooms.invite(member, d.userId));
    on(C2S.REMATCH, null, () => rooms.rematch(user.id));
    on(C2S.QUEUE_JOIN, queueSchema, (d) => rooms.queueJoin(member, d.gameType, d.players, d.skill));
    on(C2S.ROOM_END, null, () => rooms.endMatch(user.id));
    on(C2S.ROOM_LOBBY, null, () => rooms.returnToLobby(user.id));
    on(C2S.CHAT_SEND, chatSchema, (d) => rooms.chat(user.id, { text: d.text }));
    on(C2S.CHAT_QUICK, quickChatSchema, (d) => rooms.chat(user.id, { quick: d.id }));
    on(C2S.REACTION, reactionSchema, (d) => rooms.react(user.id, d.emote));
    on(C2S.QUEUE_LEAVE, null, () => rooms.queueLeave(user.id));

    // One generic action event plus game-specific conveniences; all hit the same validation path.
    on(C2S.GAME_ACTION, actionSchema, (d) => rooms.action(user.id, d.action, d.seq));
    on(C2S.ROLL_DICE, seqOnly, (d) => rooms.action(user.id, { type: 'roll' }, d.seq));
    on(C2S.PLAY_CARD, playCardSchema, ({ seq, ...card }) => rooms.action(user.id, { type: 'play', ...card }, seq));
    on(C2S.SUBMIT_ANSWER, answerSchema, (d) => rooms.action(user.id, { type: 'answer', text: d.text }, d.seq));

    socket.on('disconnect', () => {
      if (!presence.remove(user.id)) return;
      void broadcastPresence(user.id, false);
      rooms.onDisconnect(user.id);
    });
  });
}
