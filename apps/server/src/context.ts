import type { Server } from 'socket.io';
import type { Db } from '@playverse/database';
import type { GameModule } from '@playverse/game-engine';
import type { GameType } from '@playverse/shared';
import type { Config } from './config';
import type { RoomManager } from './realtime/roomManager';
import type { Presence } from './realtime/presence';

export interface Ctx {
  db: Db;
  config: Config;
  io: Server;
  games: Record<GameType, GameModule>;
  rooms: RoomManager;
  presence: Presence;
}
