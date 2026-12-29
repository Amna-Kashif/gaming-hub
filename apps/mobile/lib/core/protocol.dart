/// Dart mirror of `packages/shared/src/index.ts` (brand, event names, catalog ids, avatars, level curve).
library;

import 'dart:math' as math;

/// The one place the product name lives in the app.
class Brand {
  const Brand._();
  static const name = 'GameHub';
  static const wordmark = 'GAMEHUB';
  static const tagline = 'Good Games. Great Company.';
  static const description = 'Bring your friends together, challenge your skills, and enjoy your favorite games — anytime, anywhere.';
}

/// Client → server events. Every event takes one JSON payload and an ack.
class C2S {
  const C2S._();
  static const roomCreate = 'create_room';
  static const roomJoin = 'join_room';
  static const roomLeave = 'leave_room';
  static const roomReady = 'player_ready';
  static const roomAddAi = 'add_ai';
  static const roomKick = 'kick_seat';
  static const roomSettings = 'update_settings';
  static const roomStart = 'start_game';
  static const roomSync = 'sync_room';
  static const roomInvite = 'invite_friend';
  static const roomEnd = 'end_match';
  static const roomLobby = 'return_to_lobby';
  static const chatSend = 'chat_send';
  static const chatQuick = 'chat_quick';
  static const reaction = 'reaction_send';
  static const gameAction = 'make_move';
  static const rematch = 'rematch_request';
  static const queueJoin = 'queue_join';
  static const queueLeave = 'queue_leave';
}

/// Server → client events.
class S2C {
  const S2C._();
  static const roomState = 'room_state';
  static const roomClosed = 'room_closed';
  static const gameState = 'game_state_update';
  static const gameFinished = 'game_finished';
  static const playerDisconnected = 'player_disconnected';
  static const playerReconnected = 'player_reconnected';
  static const matchFound = 'match_found';
  static const queueStatus = 'queue_status';
  static const invite = 'invite_received';
  static const presence = 'presence_update';
  static const chat = 'chat_message';
  static const chatHistory = 'chat_history';
  static const reaction = 'reaction';
  static const friendsChanged = 'friends_changed';
}

class GameTypes {
  const GameTypes._();
  static const ludo = 'ludo';
  static const wordBattle = 'word-battle';
  static const colorClash = 'color-clash';
  static const all = [ludo, wordBattle, colorClash];

  static String label(String? type) => switch (type) {
        ludo => 'Ludo',
        wordBattle => 'Word Battle',
        colorClash => 'Color Clash',
        _ => type ?? 'Game',
      };
}

const difficulties = ['easy', 'medium', 'hard'];

/// Avatar preset ids (historical names). Stored on the server as `preset:<id>`.
const avatarIds = ['fox', 'owl', 'cat', 'panda', 'robot', 'rocket', 'ghost', 'dragon', 'octopus', 'unicorn', 'alien', 'tiger'];

/// Each preset is drawn as an original game-piece emblem with this name.
const avatarLabels = <String, String>{
  'fox': 'Pawn',
  'owl': 'Die',
  'cat': 'Star',
  'panda': 'Crown',
  'robot': 'Rook',
  'rocket': 'Arrow',
  'ghost': 'Moon',
  'dragon': 'Flame',
  'octopus': 'Wave',
  'unicorn': 'Diamond',
  'alien': 'Leaf',
  'tiger': 'Sun',
};

String avatarId(String? avatar) {
  final a = avatar ?? '';
  return a.startsWith('preset:') ? a.substring(7) : a;
}

/// One-tap chat lines, sent by index (`chat_quick {id}`).
const quickChat = ['Good luck!', 'Nice move!', 'Well played', 'Oops…', 'Thanks!', 'So close!', 'One more?', 'Good game'];

/// Reaction ids (`reaction_send {emote}`); the client draws its own icon for each.
const reactions = ['clap', 'laugh', 'wow', 'think', 'sad', 'heart'];

const reactionLabels = <String, String>{'clap': 'Applause', 'laugh': 'Laugh', 'wow': 'Wow', 'think': 'Thinking', 'sad': 'Sad', 'heart': 'Love it'};

/// Report reasons accepted by `POST /reports`.
const reportReasons = <String, String>{
  'abusive-chat': 'Abusive chat',
  'cheating': 'Cheating',
  'harassment': 'Harassment',
  'inappropriate-name': 'Inappropriate name',
  'other': 'Something else',
};

/// XP → level curve shared by all clients (display only; the server stores the level).
int levelForXp(int xp) => math.sqrt(math.max(0, xp) / 100).floor() + 1;
int xpForLevel(int level) => (level - 1) * (level - 1) * 100;

class Limits {
  const Limits._();
  static const usernameMin = 3;
  static const usernameMax = 20;
  static const passwordMin = 8;
  static const roomCodeLength = 6;
  static const chatMax = 200;
  static const reportDetailsMax = 500;
}

String cap(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);
