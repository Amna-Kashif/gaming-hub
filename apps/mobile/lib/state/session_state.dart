import 'dart:async';

import 'package:flutter/foundation.dart';

import '../core/models/game_views.dart';
import '../core/models/json.dart';
import '../core/models/room.dart';
import '../core/protocol.dart';
import '../core/socket_service.dart';

/// A reaction a seat sent a moment ago (shown briefly on that player's chip).
class SeatReaction {
  final String emote;
  final int serial;
  const SeatReaction(this.emote, this.serial);
}

/// The realtime session: the room the user sits in, the running match, room chat and matchmaking.
///
/// This class never decides game outcomes. It stores the server's per-player `view`
/// and forwards actions (`make_move` with a strictly increasing `seq`).
class SessionState extends ChangeNotifier {
  SessionState(this.socket) {
    _eventSub = socket.events.listen(_onEvent);
    _statusSub = socket.statusChanges.listen(_onStatus);
  }

  final SocketService socket;
  late final StreamSubscription<SocketEvent> _eventSub;
  late final StreamSubscription<SocketStatus> _statusSub;

  RoomView? room;
  GameUpdate? game;
  GameFinished? finished;
  QueueStatus queue = const QueueStatus();

  /// Room chat as delivered by the server (`chat_history` + `chat_message`). In memory only.
  List<ChatMessage> chat = const [];

  /// Messages from other players that arrived while the chat panel was closed.
  int unreadChat = 0;
  bool _chatOpen = false;

  /// Latest reaction per seat; entries expire after [reactionLife].
  final Map<int, SeatReaction> reactions = {};
  final Map<int, Timer> _reactionTimers = {};
  int _reactionSerial = 0;
  static const reactionLife = Duration(milliseconds: 2600);

  /// `serverTime - localTime` in ms, measured on every game update.
  int clockOffset = 0;

  /// Replay protection: strictly increasing per action, seeded from the clock so it survives restarts.
  int _seq = DateTime.now().millisecondsSinceEpoch;

  final _notices = StreamController<String>.broadcast();
  final _updates = StreamController<GameUpdate>.broadcast();
  final _turns = StreamController<String>.broadcast();

  /// Human-readable one-off notices (room closed, player dropped…) for snackbars.
  Stream<String> get notices => _notices.stream;

  /// Every `game_state_update`, for event-driven animation and sound.
  Stream<GameUpdate> get updates => _updates.stream;

  /// Fires with the game type when the turn passes to this player (turn-based games only).
  Stream<String> get turnStarted => _turns.stream;

  SocketStatus get connection => socket.status;
  bool get online => socket.isConnected;
  int get serverNow => DateTime.now().millisecondsSinceEpoch + clockOffset;
  int nextSeq() => ++_seq;

  void _onStatus(SocketStatus s) {
    if (s == SocketStatus.connected) {
      // The server pushes room/game state on every (re)connection. Asking again is harmless and
      // tells us when a room we still show no longer exists.
      socket.emit(C2S.roomSync).then((ack) {
        if (!ack.ok && ack.code == 'NOT_IN_ROOM' && room != null) {
          _clearRoom();
          _notices.add('The room is no longer available.');
          notifyListeners();
        }
      });
    }
    if (s == SocketStatus.idle) {
      queue = const QueueStatus();
    }
    notifyListeners();
  }

  void _clearRoom() {
    room = null;
    game = null;
    finished = null;
    _clearChat();
  }

  void _clearChat() {
    chat = const [];
    unreadChat = 0;
    for (final t in _reactionTimers.values) {
      t.cancel();
    }
    _reactionTimers.clear();
    reactions.clear();
  }

  static bool _myTurn(GameView? v) => switch (v) {
        LudoView l => l.myTurn,
        CcView c => c.myTurn,
        _ => false,
      };

  void _onEvent(SocketEvent e) {
    final d = e.data;
    switch (e.name) {
      case S2C.roomState:
        final next = RoomView.fromJson(d);
        if (room != null && room!.code != next.code) _clearChat();
        room = next;
        if (next.isLobby) {
          game = null;
          finished = null;
        } else if (next.isPlaying) {
          // A rematch started. The previous board stays until the new game_state_update lands
          // (it may arrive before or after this room_state).
          finished = null;
        }
        if (game != null && game!.code != next.code) game = null;
        queue = const QueueStatus();
      case S2C.gameState:
        final update = GameUpdate.fromJson(d);
        if (update.view == null) return;
        if (update.serverTime > 0) clockOffset = update.serverTime - DateTime.now().millisecondsSinceEpoch;
        final wasMine = game != null && game!.code == update.code && _myTurn(game!.view);
        game = update;
        _updates.add(update);
        if (!wasMine && _myTurn(update.view)) _turns.add(update.gameType);
      case S2C.gameFinished:
        finished = GameFinished.fromJson(d);
      case S2C.roomClosed:
        final code = asString(d['code']);
        if (room != null && room!.code != code) return;
        final reason = asString(d['reason']);
        _clearRoom();
        final msg = switch (reason) {
          'kicked' => 'You were removed from the room by the host.',
          'abandoned' => 'The match was abandoned because everyone left.',
          'expired' => 'The room expired.',
          'empty' => 'The room was closed.',
          _ => null, // 'left' — the user did this themselves
        };
        if (msg != null) _notices.add(msg);
      case S2C.playerDisconnected:
        final seat = asIntOrNull(d['seat']);
        if (room != null && seat != room!.yourSeat) {
          _notices.add('${room!.nameOf(seat)} lost connection. The server will play for them if they do not return.');
        }
        return;
      case S2C.playerReconnected:
        final seat = asIntOrNull(d['seat']);
        if (room != null && seat != room!.yourSeat) _notices.add('${room!.nameOf(seat)} is back.');
        return;
      case S2C.matchFound:
        queue = const QueueStatus();
      case S2C.queueStatus:
        queue = QueueStatus.fromJson(d);
      case S2C.chatHistory:
        if (room != null && asString(d['code']) != room!.code) return;
        chat = asJsonList(d['messages']).map(ChatMessage.fromJson).toList();
      case S2C.chat:
        if (room != null && asString(d['code']) != room!.code) return;
        final m = ChatMessage.fromJson(asJson(d['message']));
        if (chat.any((c) => c.id == m.id)) return;
        chat = [...chat, m];
        if (chat.length > 80) chat = chat.sublist(chat.length - 80);
        if (!_chatOpen && (m.seat == null || m.seat != room?.yourSeat)) unreadChat++;
      case S2C.reaction:
        final seat = asIntOrNull(d['seat']);
        if (seat == null || (room != null && asString(d['code']) != room!.code)) return;
        final serial = ++_reactionSerial;
        reactions[seat] = SeatReaction(asString(d['emote']), serial);
        _reactionTimers[seat]?.cancel();
        _reactionTimers[seat] = Timer(reactionLife, () {
          if (reactions[seat]?.serial == serial) {
            reactions.remove(seat);
            _reactionTimers.remove(seat);
            notifyListeners();
          }
        });
      default:
        return;
    }
    notifyListeners();
  }

  // ---------------------------------------------------------------- room actions
  Future<Ack> createRoom({required String gameType, required int maxPlayers, Json? settings, List<String> ai = const [], bool autoStart = false}) =>
      socket.emit(C2S.roomCreate, {
        'gameType': gameType,
        'maxPlayers': maxPlayers,
        'settings': ?settings,
        if (ai.isNotEmpty) 'ai': ai,
        if (autoStart) 'autoStart': true,
      });

  Future<Ack> joinRoom(String code) => socket.emit(C2S.roomJoin, {'code': code.trim().toUpperCase()});

  Future<Ack> leaveRoom() async {
    final ack = await socket.emit(C2S.roomLeave);
    if (ack.ok || ack.code == 'NOT_IN_ROOM') {
      _clearRoom();
      notifyListeners();
    }
    return ack;
  }

  Future<Ack> setReady(bool ready) => socket.emit(C2S.roomReady, {'ready': ready});
  Future<Ack> addAi(String difficulty) => socket.emit(C2S.roomAddAi, {'difficulty': difficulty});
  Future<Ack> kick(int seat) => socket.emit(C2S.roomKick, {'seat': seat});
  Future<Ack> updateSettings({Json? settings, int? maxPlayers}) =>
      socket.emit(C2S.roomSettings, {'settings': ?settings, 'maxPlayers': ?maxPlayers});
  Future<Ack> startGame() => socket.emit(C2S.roomStart);
  Future<Ack> inviteFriend(String userId) => socket.emit(C2S.roomInvite, {'userId': userId});
  Future<Ack> rematch() => socket.emit(C2S.rematch);
  Future<Ack> sync() => socket.emit(C2S.roomSync);

  /// Host of a private room: stop the running match (no result) and go back to the lobby.
  Future<Ack> endMatch() => socket.emit(C2S.roomEnd);

  /// After a match: take everyone still present back to the lobby.
  Future<Ack> returnToLobby() => socket.emit(C2S.roomLobby);

  // ---------------------------------------------------------------- chat
  Future<Ack> sendChat(String text) => socket.emit(C2S.chatSend, {'text': text});
  Future<Ack> sendQuickChat(int id) => socket.emit(C2S.chatQuick, {'id': id});
  Future<Ack> sendReaction(String emote) => socket.emit(C2S.reaction, {'emote': emote});

  /// The chat panel reports when it is on screen so new messages stop counting as unread.
  void setChatOpen(bool open) {
    _chatOpen = open;
    if (open && unreadChat != 0) {
      unreadChat = 0;
      notifyListeners();
    }
  }

  // ---------------------------------------------------------------- game actions
  /// Sends a game action. The server validates it; an illegal one just returns a failed ack.
  Future<Ack> act(Json action) => socket.emit(C2S.gameAction, {'action': action, 'seq': nextSeq()});

  // ---------------------------------------------------------------- matchmaking
  /// [skill] `similar` only seats you with players of a nearby rating; `any` takes the first table.
  Future<Ack> queueJoin(String gameType, int players, {String skill = 'any'}) async {
    final ack = await socket.emit(C2S.queueJoin, {'gameType': gameType, 'players': players, 'skill': skill});
    if (ack.ok && !queue.queued && room == null) {
      queue = QueueStatus(queued: true, gameType: gameType, players: players, skill: skill);
      notifyListeners();
    }
    return ack;
  }

  Future<Ack> queueLeave() async {
    final ack = await socket.emit(C2S.queueLeave);
    queue = const QueueStatus();
    notifyListeners();
    return ack;
  }

  /// Drops all session state (on sign-out).
  void reset() {
    _clearRoom();
    queue = const QueueStatus();
    notifyListeners();
  }

  @override
  void dispose() {
    _eventSub.cancel();
    _statusSub.cancel();
    for (final t in _reactionTimers.values) {
      t.cancel();
    }
    _notices.close();
    _updates.close();
    _turns.close();
    super.dispose();
  }
}
