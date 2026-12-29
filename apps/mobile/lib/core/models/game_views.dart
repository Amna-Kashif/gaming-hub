/// Per-player game views pushed by the server in `game_state_update`.
/// These are render models only — legality (`legal`, `playable`) is decided by the server.
library;

import 'json.dart';

sealed class GameView {
  const GameView();

  int? get yourSeat;
  int? get winner;
  int? get deadline;
  int get version;
  bool get isFinished;

  static GameView? parse(Json j) => switch (j['game']) {
        'ludo' => LudoView.fromJson(j),
        'color-clash' => CcView.fromJson(j),
        'word-battle' => WbView.fromJson(j),
        _ => null,
      };
}

// ------------------------------------------------------------------ Ludo

class LudoPlayer {
  final int seat;
  final int color;
  final String colorName;
  final List<int> tokens;
  final int home;
  const LudoPlayer({required this.seat, required this.color, required this.colorName, required this.tokens, required this.home});
  factory LudoPlayer.fromJson(Json j) => LudoPlayer(
        seat: asInt(j['seat']),
        color: asInt(j['color']).clamp(0, 3),
        colorName: asString(j['colorName']),
        tokens: asIntList(j['tokens']),
        home: asInt(j['home']),
      );
}

class LudoLastMove {
  final int seat;
  final int token;
  final int from;
  final int to;
  final int captured;
  const LudoLastMove(this.seat, this.token, this.from, this.to, this.captured);
}

class LudoView extends GameView {
  final List<LudoPlayer> players;
  final int turnSeat;
  final String phase; // roll | move | finished
  final int? dice;
  final int sixes;
  final List<int> legal;
  @override
  final int? deadline;
  @override
  final int? winner;
  final LudoLastMove? lastMove;
  @override
  final int version;
  @override
  final int? yourSeat;
  final int turnSeconds;

  const LudoView({
    required this.players,
    required this.turnSeat,
    required this.phase,
    required this.dice,
    required this.sixes,
    required this.legal,
    required this.deadline,
    required this.winner,
    required this.lastMove,
    required this.version,
    required this.yourSeat,
    required this.turnSeconds,
  });

  factory LudoView.fromJson(Json j) {
    final lm = j['lastMove'];
    return LudoView(
      players: asJsonList(j['players']).map(LudoPlayer.fromJson).toList(),
      turnSeat: asInt(j['turnSeat']),
      phase: asString(j['phase'], 'roll'),
      dice: asIntOrNull(j['dice']),
      sixes: asInt(j['sixes']),
      legal: asIntList(j['legal']),
      deadline: asIntOrNull(j['deadline']),
      winner: asIntOrNull(j['winner']),
      lastMove: lm is Map ? LudoLastMove(asInt(lm['seat']), asInt(lm['token']), asInt(lm['from']), asInt(lm['to']), asList(lm['captured']).length) : null,
      version: asInt(j['version']),
      yourSeat: asIntOrNull(j['yourSeat']),
      turnSeconds: asInt(asJson(j['settings'])['turnSeconds'], 30),
    );
  }

  @override
  bool get isFinished => phase == 'finished';
  bool get myTurn => !isFinished && yourSeat != null && turnSeat == yourSeat;
}

// ------------------------------------------------------------------ Color Clash

class CcCard {
  final int id;
  final String color; // coral | azure | lime | amber | wild
  final String kind; // num | skip | reverse | draw2 | wild | wild4
  final int? value;
  const CcCard({required this.id, required this.color, required this.kind, this.value});
  factory CcCard.fromJson(Json j) => CcCard(id: asInt(j['id']), color: asString(j['color'], 'wild'), kind: asString(j['kind'], 'num'), value: asIntOrNull(j['value']));
  bool get isWild => color == 'wild';
}

class CcPlayer {
  final int seat;
  final int cardCount;
  final bool declared;
  const CcPlayer(this.seat, this.cardCount, this.declared);
}

class CcView extends GameView {
  final List<CcPlayer> players;
  final List<CcCard> hand;
  final List<int> playable;
  final CcCard top;
  final String color;
  final int deckCount;
  final int turnSeat;
  final int dir;
  final String phase; // play | drawn | finished
  final int pendingDraw;
  final int? drawnCardId;
  final int? vulnerable;
  @override
  final int? deadline;
  @override
  final int? winner;
  @override
  final int version;
  @override
  final int? yourSeat;
  final int turnSeconds;
  final bool lastCardCall;

  const CcView({
    required this.players,
    required this.hand,
    required this.playable,
    required this.top,
    required this.color,
    required this.deckCount,
    required this.turnSeat,
    required this.dir,
    required this.phase,
    required this.pendingDraw,
    required this.drawnCardId,
    required this.vulnerable,
    required this.deadline,
    required this.winner,
    required this.version,
    required this.yourSeat,
    required this.turnSeconds,
    required this.lastCardCall,
  });

  factory CcView.fromJson(Json j) {
    final settings = asJson(j['settings']);
    return CcView(
      players: asJsonList(j['players']).map((p) => CcPlayer(asInt(p['seat']), asInt(p['cardCount']), asBool(p['declared']))).toList(),
      hand: asJsonList(j['hand']).map(CcCard.fromJson).toList(),
      playable: asIntList(j['playable']),
      top: CcCard.fromJson(asJson(j['top'])),
      color: asString(j['color'], 'coral'),
      deckCount: asInt(j['deckCount']),
      turnSeat: asInt(j['turnSeat']),
      dir: asInt(j['dir'], 1),
      phase: asString(j['phase'], 'play'),
      pendingDraw: asInt(j['pendingDraw']),
      drawnCardId: asIntOrNull(j['drawnCardId']),
      vulnerable: asIntOrNull(j['vulnerable']),
      deadline: asIntOrNull(j['deadline']),
      winner: asIntOrNull(j['winner']),
      version: asInt(j['version']),
      yourSeat: asIntOrNull(j['yourSeat']),
      turnSeconds: asInt(settings['turnSeconds'], 30),
      lastCardCall: asBool(settings['lastCardCall'], true),
    );
  }

  @override
  bool get isFinished => phase == 'finished';
  bool get myTurn => !isFinished && yourSeat != null && turnSeat == yourSeat;
  CcPlayer? get me {
    for (final p in players) {
      if (p.seat == yourSeat) return p;
    }
    return null;
  }
}

// ------------------------------------------------------------------ Word Battle

class WbChallenge {
  final String type; // guess | scramble | missing | clue
  final String category;
  final String difficulty;
  final int length;
  final List<String> clues;
  final String? definition;
  final String? scrambled;
  final List<String?> pattern;
  const WbChallenge({
    required this.type,
    required this.category,
    required this.difficulty,
    required this.length,
    required this.clues,
    required this.definition,
    required this.scrambled,
    required this.pattern,
  });
  factory WbChallenge.fromJson(Json j) => WbChallenge(
        type: asString(j['type'], 'clue'),
        category: asString(j['category']),
        difficulty: asString(j['difficulty'], 'easy'),
        length: asInt(j['length']),
        clues: asList(j['clues']).map((e) => e.toString()).toList(),
        definition: asStringOrNull(j['definition']),
        scrambled: asStringOrNull(j['scrambled']),
        pattern: asList(j['pattern']).map((e) => e?.toString()).toList(),
      );
}

class WbPlayer {
  final int seat;
  final int score;
  final int streak;
  final bool answered;
  final int correct;
  const WbPlayer(this.seat, this.score, this.streak, this.answered, this.correct);
}

class WbYou {
  final bool answered;
  final int gained;
  final int hintsLeft;
  final int attemptsLeft;
  const WbYou(this.answered, this.gained, this.hintsLeft, this.attemptsLeft);
}

class WbResult {
  final int seat;
  final bool correct;
  final int gained;
  final int? timeMs;
  const WbResult(this.seat, this.correct, this.gained, this.timeMs);
}

class WbReveal {
  final String answer;
  final String definition;
  final List<WbResult> results;
  const WbReveal(this.answer, this.definition, this.results);
}

class WbView extends GameView {
  final int round;
  final int totalRounds;
  final String phase; // round | reveal | finished
  final WbChallenge challenge;
  final int roundStart;
  final int roundEnd;
  @override
  final int? deadline;
  final List<WbPlayer> players;
  final WbYou? you;
  final WbReveal? reveal;
  @override
  final int? winner;
  @override
  final int version;
  @override
  final int? yourSeat;
  final bool hintsEnabled;

  const WbView({
    required this.round,
    required this.totalRounds,
    required this.phase,
    required this.challenge,
    required this.roundStart,
    required this.roundEnd,
    required this.deadline,
    required this.players,
    required this.you,
    required this.reveal,
    required this.winner,
    required this.version,
    required this.yourSeat,
    required this.hintsEnabled,
  });

  factory WbView.fromJson(Json j) {
    final you = j['you'];
    final reveal = j['reveal'];
    return WbView(
      round: asInt(j['round'], 1),
      totalRounds: asInt(j['totalRounds'], 1),
      phase: asString(j['phase'], 'round'),
      challenge: WbChallenge.fromJson(asJson(j['challenge'])),
      roundStart: asInt(j['roundStart']),
      roundEnd: asInt(j['roundEnd']),
      deadline: asIntOrNull(j['deadline']),
      players: asJsonList(j['players']).map((p) => WbPlayer(asInt(p['seat']), asInt(p['score']), asInt(p['streak']), asBool(p['answered']), asInt(p['correct']))).toList(),
      you: you is Map ? WbYou(asBool(you['answered']), asInt(you['gained']), asInt(you['hintsLeft']), asInt(you['attemptsLeft'])) : null,
      reveal: reveal is Map
          ? WbReveal(
              asString(reveal['answer']),
              asString(reveal['definition']),
              asJsonList(reveal['results']).map((r) => WbResult(asInt(r['seat']), asBool(r['correct']), asInt(r['gained']), asIntOrNull(r['timeMs']))).toList(),
            )
          : null,
      winner: asIntOrNull(j['winner']),
      version: asInt(j['version']),
      yourSeat: asIntOrNull(j['yourSeat']),
      hintsEnabled: asBool(asJson(j['settings'])['hints'], true),
    );
  }

  @override
  bool get isFinished => phase == 'finished';
}
