/// Socket payload models: RoomView, game_state_update envelope, game_finished.
library;

import 'game_views.dart';
import 'json.dart';

class RoomSeat {
  final int seat;
  final String? userId;
  final String name;
  final String avatar;
  final bool isAI;
  final String? difficulty;
  final bool ready;
  final bool connected;
  final bool autopilot;
  final bool isHost;

  const RoomSeat({
    required this.seat,
    this.userId,
    required this.name,
    required this.avatar,
    this.isAI = false,
    this.difficulty,
    this.ready = false,
    this.connected = true,
    this.autopilot = false,
    this.isHost = false,
  });

  factory RoomSeat.fromJson(Json j) => RoomSeat(
        seat: asInt(j['seat']),
        userId: asStringOrNull(j['userId']),
        name: asString(j['name'], 'Player'),
        avatar: asString(j['avatar'], 'preset:fox'),
        isAI: asBool(j['isAI']),
        difficulty: asStringOrNull(j['difficulty']),
        ready: asBool(j['ready']),
        connected: asBool(j['connected'], true),
        autopilot: asBool(j['autopilot']),
        isHost: asBool(j['isHost']),
      );
}

class RoomView {
  final String code;
  final String gameType;
  final String status; // lobby | playing | finished
  final String visibility;
  final String hostId;
  final int maxPlayers;
  final Json settings;
  final List<RoomSeat> seats;
  final int? yourSeat;
  final List<int> rematchVotes;

  const RoomView({
    required this.code,
    required this.gameType,
    required this.status,
    required this.visibility,
    required this.hostId,
    required this.maxPlayers,
    required this.settings,
    required this.seats,
    required this.yourSeat,
    required this.rematchVotes,
  });

  factory RoomView.fromJson(Json j) => RoomView(
        code: asString(j['code']),
        gameType: asString(j['gameType']),
        status: asString(j['status'], 'lobby'),
        visibility: asString(j['visibility'], 'private'),
        hostId: asString(j['hostId']),
        maxPlayers: asInt(j['maxPlayers'], 4),
        settings: asJson(j['settings']),
        seats: asJsonList(j['seats']).map(RoomSeat.fromJson).toList(),
        yourSeat: asIntOrNull(j['yourSeat']),
        rematchVotes: asIntList(j['rematchVotes']),
      );

  bool get isLobby => status == 'lobby';
  bool get isPlaying => status == 'playing';
  bool get isFinished => status == 'finished';

  RoomSeat? seatOf(int? seat) {
    for (final s in seats) {
      if (s.seat == seat) return s;
    }
    return null;
  }

  RoomSeat? get me => seatOf(yourSeat);
  bool get amHost => me?.isHost ?? false;
  String nameOf(int? seat) => seatOf(seat)?.name ?? 'Player';
}

/// `game_state_update` envelope with the per-player view already parsed.
class GameUpdate {
  final String code;
  final String gameType;
  final int version;
  final int serverTime;
  final GameView? view;
  final List<Json> events;

  const GameUpdate({required this.code, required this.gameType, required this.version, required this.serverTime, required this.view, required this.events});

  factory GameUpdate.fromJson(Json j) => GameUpdate(
        code: asString(j['code']),
        gameType: asString(j['gameType']),
        version: asInt(j['version']),
        serverTime: asInt(j['serverTime']),
        view: GameView.parse(asJson(j['view'])),
        events: asJsonList(j['events']),
      );
}

class SeatReward {
  final int xp;
  final int points;
  final List<String> newAchievements;

  /// Ids of daily challenges this match completed.
  final List<String> challengesCompleted;

  /// Rating change; non-zero only for ranked (public matchmaking) results.
  final int ratingDelta;
  const SeatReward(this.xp, this.points, this.newAchievements, {this.challengesCompleted = const [], this.ratingDelta = 0});

  factory SeatReward.fromJson(Json r) => SeatReward(
        asInt(r['xp']),
        asInt(r['points']),
        asList(r['newAchievements']).map((e) => e.toString()).toList(),
        challengesCompleted: asList(r['challengesCompleted']).map((e) => e.toString()).toList(),
        ratingDelta: asInt(r['ratingDelta']),
      );
}

class GameFinished {
  final String code;
  final String gameType;
  final int? winnerSeat;
  final List<int> ranking;
  final Map<int, int> scores;
  final Map<int, SeatReward> rewards;

  const GameFinished({required this.code, required this.gameType, required this.winnerSeat, required this.ranking, required this.scores, required this.rewards});

  factory GameFinished.fromJson(Json j) {
    final scores = <int, int>{};
    asJson(j['scores']).forEach((k, v) {
      final seat = int.tryParse(k);
      if (seat != null) scores[seat] = asInt(v);
    });
    final rewards = <int, SeatReward>{};
    asJson(j['rewards']).forEach((k, v) {
      final seat = int.tryParse(k);
      if (seat != null) rewards[seat] = SeatReward.fromJson(asJson(v));
    });
    return GameFinished(
      code: asString(j['code']),
      gameType: asString(j['gameType']),
      winnerSeat: asIntOrNull(j['winnerSeat']),
      ranking: asIntList(j['ranking']),
      scores: scores,
      rewards: rewards,
    );
  }
}

class QueueStatus {
  final bool queued;
  final String? gameType;
  final int? players;
  final int? waiting;

  /// `any` | `similar`
  final String skill;
  const QueueStatus({this.queued = false, this.gameType, this.players, this.waiting, this.skill = 'any'});
  factory QueueStatus.fromJson(Json j) => QueueStatus(
        queued: asBool(j['queued']),
        gameType: asStringOrNull(j['gameType']),
        players: asIntOrNull(j['players']),
        waiting: asIntOrNull(j['waiting']),
        skill: asString(j['skill'], 'any'),
      );
}

/// A room chat line (`chat_message`, `chat_history`).
class ChatMessage {
  final String id;
  final int? seat;
  final String? userId;
  final String name;

  /// `text` | `quick` | `system`
  final String kind;
  final String text;
  final int at;

  const ChatMessage({required this.id, this.seat, this.userId, required this.name, this.kind = 'text', required this.text, this.at = 0});

  bool get isSystem => kind == 'system';

  factory ChatMessage.fromJson(Json j) => ChatMessage(
        id: asString(j['id']),
        seat: asIntOrNull(j['seat']),
        userId: asStringOrNull(j['userId']),
        name: asString(j['name'], 'Player'),
        kind: asString(j['kind'], 'text'),
        text: asString(j['text']),
        at: asInt(j['at']),
      );
}
