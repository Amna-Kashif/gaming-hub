import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/ludo_board.dart';
import '../../core/models/game_views.dart';
import '../../core/models/json.dart';
import '../../core/models/room.dart';
import '../../core/theme.dart';
import '../../state/session_state.dart';
import '../../state/settings_state.dart';
import '../../widgets/table_art.dart';
import '../../widgets/tiles.dart';
import 'game_common.dart';

/// Ludo board. Renders the server view; the only decisions made here are presentational.
/// Which tokens can move is `view.legal`, and a move is sent as `{type:'move', token}`.
class LudoGame extends StatefulWidget {
  final RoomView room;
  final LudoView view;
  const LudoGame({super.key, required this.room, required this.view});

  @override
  State<LudoGame> createState() => _LudoGameState();
}

class _LudoGameState extends State<LudoGame> with SingleTickerProviderStateMixin {
  late final AnimationController _pulse;
  StreamSubscription<GameUpdate>? _sub;
  Timer? _rollTimer;
  Timer? _autoTimer;
  final _rng = math.Random();

  int? _dice; // last rolled value (kept on screen after the turn passes)
  int _rollFace = 1;
  bool _rolling = false;
  bool _sending = false;
  String? _message;
  int _autoVersion = -1;

  SessionState get _session => context.read<SessionState>();
  SettingsState get _settings => context.read<SettingsState>();

  @override
  void initState() {
    super.initState();
    _pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));
    _dice = widget.view.dice;
    _sub = _session.updates.listen(_onUpdate);
    if (!_settings.reduceMotion) _pulse.repeat(reverse: true);
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeAutoMove());
  }

  @override
  void didUpdateWidget(LudoGame old) {
    super.didUpdateWidget(old);
    if (widget.view.dice != null) _dice = widget.view.dice;
    if (widget.view.version < old.view.version) {
      // a rematch started: versions begin again
      _autoVersion = -1;
      _message = null;
      _dice = widget.view.dice;
    }
    if (widget.view.version != old.view.version) {
      _sending = false;
      _maybeAutoMove();
    }
  }

  @override
  void dispose() {
    _sub?.cancel();
    _rollTimer?.cancel();
    _autoTimer?.cancel();
    _pulse.dispose();
    super.dispose();
  }

  void _onUpdate(GameUpdate u) {
    if (u.view is! LudoView || !mounted) return;
    String? message;
    int? rolled;
    for (final e in u.events) {
      final seat = asIntOrNull(e['seat']);
      final who = seatLabel(widget.room, seat);
      switch (e['type']) {
        case 'rolled':
          rolled = asIntOrNull(e['dice']);
          message = '$who rolled $rolled';
        case 'no_move':
          message = '$who rolled ${e['dice']} — no move available';
        case 'three_sixes':
          message = 'Three sixes in a row — $who ${seat == widget.room.yourSeat ? 'lose' : 'loses'} the turn';
        case 'captured':
          message = '${seatLabel(widget.room, asIntOrNull(e['by']))} captured ${seat == widget.room.yourSeat ? 'your' : "$who's"} token';
        case 'home':
          message = '$who brought a token home';
        case 'timeout':
          message = '$who ran out of time';
      }
    }
    if (rolled != null) _startRoll(rolled);
    if (u.events.any((e) => e['type'] == 'moved' || e['type'] == 'captured')) _settings.cue(strong: u.events.any((e) => e['type'] == 'captured'));
    if (message != null) setState(() => _message = message);
  }

  /// Cosmetic dice tumble before the server's value is shown.
  void _startRoll(int value) {
    _rollTimer?.cancel();
    _settings.cue();
    if (_settings.reduceMotion) {
      setState(() {
        _dice = value;
        _rolling = false;
      });
      return;
    }
    var ticks = 0;
    setState(() => _rolling = true);
    _rollTimer = Timer.periodic(const Duration(milliseconds: 70), (t) {
      if (!mounted) return t.cancel();
      ticks++;
      if (ticks >= 6) {
        t.cancel();
        setState(() {
          _rolling = false;
          _dice = value;
        });
      } else {
        setState(() => _rollFace = 1 + _rng.nextInt(6));
      }
    });
  }

  /// With exactly one legal token there is nothing to choose, so the move is sent automatically.
  void _maybeAutoMove() {
    final v = widget.view;
    if (!v.myTurn || v.phase != 'move' || v.legal.length != 1 || _autoVersion == v.version) return;
    _autoVersion = v.version;
    final version = v.version;
    final token = v.legal.first;
    _autoTimer?.cancel();
    _autoTimer = Timer(Duration(milliseconds: _settings.reduceMotion ? 250 : 800), () {
      if (mounted && widget.view.version == version) _move(token);
    });
  }

  Future<void> _roll() async {
    if (_sending) return;
    setState(() => _sending = true);
    final ok = await runAck(context, _session.act({'type': 'roll'}));
    if (!ok && mounted) setState(() => _sending = false);
  }

  Future<void> _move(int token) async {
    if (_sending) return;
    setState(() => _sending = true);
    final ok = await runAck(context, _session.act({'type': 'move', 'token': token}));
    if (!ok && mounted) setState(() => _sending = false);
  }

  String get _status {
    final v = widget.view;
    if (v.isFinished) return v.winner == null ? 'Game over' : '${seatLabel(widget.room, v.winner)} ${v.winner == v.yourSeat ? 'win' : 'wins'}!';
    if (v.myTurn) {
      if (v.phase == 'roll') return 'Roll the dice';
      return v.legal.length == 1 ? 'Moving your only available token…' : 'Tap a highlighted token to move ${v.dice ?? ''}';
    }
    final who = widget.room.nameOf(v.turnSeat);
    return v.phase == 'roll' ? '$who is rolling…' : '$who is moving…';
  }

  @override
  Widget build(BuildContext context) {
    final v = widget.view;
    final room = widget.room;
    final settings = context.watch<SettingsState>();
    final turnColor = Gh.ludo[_playerOf(v.turnSeat)?.color ?? 0];
    final canRoll = v.myTurn && v.phase == 'roll' && !_sending;
    final face = _rolling ? _rollFace : (_dice ?? 1);

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
      child: Column(children: [
        // ------------------------------------------------ players
        LayoutBuilder(builder: (context, c) {
          final w = (c.maxWidth - 8) / 2;
          return Wrap(spacing: 8, runSpacing: 8, children: [
            for (final p in v.players)
              SizedBox(
                width: w,
                child: SeatChip(
                  room: room,
                  seat: p.seat,
                  active: !v.isFinished && p.seat == v.turnSeat,
                  color: Gh.ludo[p.color],
                  line: '${p.home}/4 home',
                ),
              ),
          ]);
        }),
        const SizedBox(height: 10),
        TurnHeader(
          status: _status,
          detail: _message,
          deadline: v.isFinished ? null : v.deadline,
          totalMs: v.turnSeconds * 1000,
          serverNow: () => _session.serverNow,
          color: turnColor,
          myTurn: v.myTurn,
        ),
        const SizedBox(height: 10),
        // ------------------------------------------------ board
        Expanded(
          child: FeltPanel(
            tone: FeltTone.ludo,
            radius: 20,
            padding: const EdgeInsets.all(8),
            child: Center(
              child: AspectRatio(
                aspectRatio: 1,
                child: LayoutBuilder(builder: (context, c) => _board(context, c.biggest.shortestSide, settings)),
              ),
            ),
          ),
        ),
        const SizedBox(height: 10),
        // ------------------------------------------------ dice
        Row(children: [
          Semantics(
            label: 'Dice showing $face',
            button: canRoll,
            child: GestureDetector(
              onTap: canRoll ? _roll : null,
              child: FeltPanel(
                tone: FeltTone.ludo,
                radius: 14,
                padding: const EdgeInsets.all(9),
                child: AnimatedRotation(
                  turns: _rolling ? 0.08 : 0,
                  duration: settings.motion(const Duration(milliseconds: 70)),
                  child: DiceFace(value: face, size: 50, color: turnColor, dimmed: v.dice == null && !_rolling && !canRoll),
                ),
              ),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: SizedBox(
              height: 56,
              child: FilledButton.icon(
              key: const Key('ludo-roll'),
              onPressed: canRoll ? _roll : null,
              icon: const Icon(Icons.casino_outlined),
              label: Text(v.isFinished
                  ? 'Game over'
                  : v.myTurn
                      ? (v.phase == 'roll' ? 'Roll dice' : 'Choose a token')
                      : 'Waiting for ${room.nameOf(v.turnSeat)}'),
            ),
            ),
          ),
        ]),
      ]),
    );
  }

  LudoPlayer? _playerOf(int seat) {
    for (final p in widget.view.players) {
      if (p.seat == seat) return p;
    }
    return null;
  }

  Widget _board(BuildContext context, double outer, SettingsState settings) {
    final v = widget.view;
    // the printed board is a little smaller than its slot so the frame fits around it
    final size = outer * 0.92;
    final cell = size / 15;
    final scheme = Theme.of(context).colorScheme;
    final ext = GhColors.of(context);
    final selectable = v.myTurn && v.phase == 'move' && !_sending;

    // Group tokens that share a cell so they can be fanned out.
    final groups = <GridPoint, List<_Tok>>{};
    for (final p in v.players) {
      for (var i = 0; i < p.tokens.length && i < 4; i++) {
        final pos = p.tokens[i].clamp(-1, ludoHomePos);
        final at = ludoTokenCoord(p.color, i, pos);
        (groups[at] ??= []).add(_Tok(p.seat, p.color, i, selectable && p.seat == v.yourSeat && v.legal.contains(i)));
      }
    }

    final box = cell * 1.5; // generous hit box around each token
    final tokens = <Widget>[];
    final onTop = <Widget>[];
    groups.forEach((at, list) {
      final n = list.length;
      final scale = n == 1 ? 1.0 : (n == 2 ? 0.82 : 0.68);
      for (var k = 0; k < n; k++) {
        final tok = list[k];
        var dx = 0.0, dy = 0.0;
        if (n > 1) {
          final a = (2 * math.pi * k / n) - math.pi / 2;
          dx = math.cos(a) * cell * 0.24;
          dy = math.sin(a) * cell * 0.24;
        }
        final cx = (at.x + 0.5) * cell + dx;
        final cy = (at.y + 0.5) * cell + dy;
        final w = AnimatedPositioned(
          key: ValueKey('tok-${tok.seat}-${tok.index}'),
          duration: settings.motion(const Duration(milliseconds: 380)),
          curve: Curves.easeInOutCubic,
          left: cx - box / 2,
          top: cy - box / 2,
          width: box,
          height: box,
          child: GestureDetector(
            behavior: tok.legal ? HitTestBehavior.opaque : HitTestBehavior.translucent,
            onTap: tok.legal ? () => _move(tok.index) : null,
            child: Center(
              child: Semantics(
                label: '${seatLabel(widget.room, tok.seat)} token ${tok.index + 1}${tok.legal ? ', can move' : ''}',
                button: tok.legal,
                child: _TokenDot(color: kLudoPieces[tok.color], size: cell * 0.7 * scale, legal: tok.legal, pulse: _pulse, ring: scheme.onSurface),
              ),
            ),
          ),
        );
        (tok.legal ? onTop : tokens).add(w);
      }
    });

    return Center(
      child: SizedBox(
        width: size,
        height: size,
        child: Stack(clipBehavior: Clip.none, children: [
          Positioned.fill(
            child: RepaintBoundary(
              child: CustomPaint(
                painter: LudoBoardPainter(
                  surface: _ivory,
                  cellFill: _ivory,
                  line: ext.border,
                  star: ext.muted,
                  activeColors: {for (final p in v.players) p.color},
                ),
              ),
            ),
          ),
          ...tokens,
          ...onTop,
        ]),
      ),
    );
  }
}

const _ivory = Color(0xFFFBF7EC);

class _Tok {
  final int seat;
  final int color;
  final int index;
  final bool legal;
  const _Tok(this.seat, this.color, this.index, this.legal);
}

class _TokenDot extends StatelessWidget {
  final Color color;
  final double size;
  final bool legal;
  final Animation<double> pulse;

  /// Colour of the ring on the board under a pawn that can move.
  final Color ring;
  const _TokenDot({required this.color, required this.size, required this.legal, required this.pulse, required this.ring});

  @override
  Widget build(BuildContext context) {
    // The pawn is drawn taller than wide and stands on the cell: lift it so its base sits at the cell centre.
    final h = PawnPiece.heightFor(size);
    final lift = Offset(0, -h * (PawnPiece.baseFraction - 0.5));
    if (!legal) return Transform.translate(offset: lift, child: PawnPiece(color: color, size: size));
    return AnimatedBuilder(
      animation: pulse,
      builder: (context, _) => Transform.translate(offset: lift, child: PawnPiece(color: color, size: size, ring: ring, ringT: pulse.value)),
    );
  }
}

/// A shaded ivory die resting on the table. [color] is the seat colour whose turn it is: a thin
/// tint on the thickness edge only, so the die itself stays ivory.
class DiceFace extends StatelessWidget {
  final int value;
  final double size;
  final Color color;
  final bool dimmed;
  const DiceFace({super.key, required this.value, this.size = 56, this.color = Gh.forest, this.dimmed = false});

  @override
  Widget build(BuildContext context) => Opacity(opacity: dimmed ? 0.55 : 1, child: DieView(value: value.clamp(1, 6), size: size));
}
