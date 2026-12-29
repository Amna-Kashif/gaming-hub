import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/game_views.dart';
import '../../core/models/json.dart';
import '../../core/models/room.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/session_state.dart';
import '../../state/settings_state.dart';
import '../../widgets/common.dart';
import '../../widgets/table_art.dart';
import '../../widgets/tiles.dart';
import 'game_common.dart';

const _ccColors = ['coral', 'azure', 'lime', 'amber'];

/// Warm ivory used for card borders, ovals and corner symbols.
const _cardEdge = Color(0xFFFBF8F2);

/// Secondary text on the charcoal felt.
const _onFelt = Color(0xFFC9CFC8);

String ccCardName(CcCard c) {
  final kind = switch (c.kind) {
    'num' => '${c.value ?? ''}',
    'skip' => 'Skip',
    'reverse' => 'Reverse',
    'draw2' => 'Draw Two',
    'wild' => 'Wild',
    'wild4' => 'Wild Draw Four',
    _ => c.kind,
  };
  return c.isWild ? kind : '${cap(c.color)} $kind';
}

/// Color Clash table. The server decides what is playable (`view.playable`); this widget
/// only draws the view and sends play / draw / pass / declare / catch actions.
class ColorClashGame extends StatefulWidget {
  final RoomView room;
  final CcView view;
  const ColorClashGame({super.key, required this.room, required this.view});

  @override
  State<ColorClashGame> createState() => _ColorClashGameState();
}

class _ColorClashGameState extends State<ColorClashGame> {
  StreamSubscription<GameUpdate>? _sub;
  String? _message;
  bool _armed = false; // "Last card!" will be called with the next play
  bool _sending = false;

  SessionState get _session => context.read<SessionState>();

  @override
  void initState() {
    super.initState();
    _sub = _session.updates.listen(_onUpdate);
  }

  @override
  void didUpdateWidget(ColorClashGame old) {
    super.didUpdateWidget(old);
    if (widget.view.version != old.view.version) _sending = false;
    if (widget.view.hand.length != 2 && _armed) _armed = false;
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  void _onUpdate(GameUpdate u) {
    if (u.view is! CcView || !mounted) return;
    final room = widget.room;
    final mine = room.yourSeat;
    String? message;
    for (final e in u.events) {
      final seat = asIntOrNull(e['seat']);
      final who = seatLabel(room, seat);
      final me = seat == mine;
      switch (e['type']) {
        case 'played':
          message = '$who played ${ccCardName(CcCard.fromJson(asJson(e['card'])))}';
        case 'drew':
          message = '$who drew ${e['count']} card${e['count'] == 1 ? '' : 's'}';
        case 'penalty_draw':
          message = '$who ${me ? 'take' : 'takes'} ${e['count']} penalty cards';
        case 'skipped':
          message = '$who ${me ? 'are' : 'is'} skipped';
        case 'reversed':
          message = 'Direction reversed';
        case 'passed':
          message = '$who passed';
        case 'last_card':
          message = '$who called "Last card!"';
        case 'caught':
          message = '${seatLabel(room, asIntOrNull(e['by']))} caught $who — ${e['count']} penalty cards';
        case 'timeout':
          message = '$who ran out of time';
      }
    }
    if (u.events.any((e) => e['type'] == 'played' || e['type'] == 'caught')) context.read<SettingsState>().cue();
    if (message != null) setState(() => _message = message);
  }

  Future<void> _act(Json action) async {
    if (_sending) return;
    setState(() => _sending = true);
    final ok = await runAck(context, _session.act(action));
    if (!ok && mounted) setState(() => _sending = false);
  }

  Future<void> _play(CcCard card) async {
    final v = widget.view;
    if (!v.myTurn) return;
    if (!v.playable.contains(card.id)) {
      showSnack(context, v.phase == 'drawn' ? 'Play the card you drew, or pass.' : "That card can't be played right now.");
      return;
    }
    String? color;
    if (card.isWild) {
      color = await _pickColor();
      if (color == null || !mounted) return;
    }
    final declare = _armed && v.hand.length == 2;
    setState(() => _armed = false);
    await _act({'type': 'play', 'cardId': card.id, 'color': ?color, if (declare) 'declare': true});
  }

  Future<String?> _pickColor() => showModalBottomSheet<String>(
        context: context,
        builder: (ctx) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Text('Choose the next colour', style: Theme.of(ctx).textTheme.titleLarge),
              const SizedBox(height: 16),
              Row(children: [
                for (final c in _ccColors)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 5),
                      child: Material(
                        color: Gh.cc(c),
                        borderRadius: BorderRadius.circular(Gh.radiusControl),
                        child: InkWell(
                          key: Key('pick-$c'),
                          borderRadius: BorderRadius.circular(Gh.radiusControl),
                          onTap: () => Navigator.pop(ctx, c),
                          child: SizedBox(
                            height: 84,
                            child: Center(child: Text(cap(c), style: const TextStyle(color: Color(0xFFFBF8F2), fontWeight: FontWeight.w800))),
                          ),
                        ),
                      ),
                    ),
                  ),
              ]),
            ]),
          ),
        ),
      );

  String get _status {
    final v = widget.view;
    if (v.isFinished) return v.winner == null ? 'Game over' : '${seatLabel(widget.room, v.winner)} ${v.winner == v.yourSeat ? 'win' : 'wins'}!';
    if (!v.myTurn) return "${widget.room.nameOf(v.turnSeat)}'s turn";
    if (v.phase == 'drawn') return 'Play the card you drew, or pass';
    if (v.pendingDraw > 0) return v.playable.isEmpty ? 'Draw ${v.pendingDraw} cards' : 'Stack a draw card or draw ${v.pendingDraw}';
    return v.playable.isEmpty ? 'No playable card — draw one' : 'Play a matching card';
  }

  @override
  Widget build(BuildContext context) {
    final v = widget.view;
    final room = widget.room;
    final t = Theme.of(context).textTheme;
    final settings = context.watch<SettingsState>();
    final ext = GhColors.of(context);
    final scheme = Theme.of(context).colorScheme;
    final others = v.players.where((p) => p.seat != v.yourSeat).toList();
    final me = v.me;
    final canDraw = v.myTurn && v.phase == 'play' && !_sending;
    final canPass = v.myTurn && v.phase == 'drawn' && !_sending;
    final canLateCall = v.lastCardCall && !v.isFinished && me != null && me.cardCount == 1 && !me.declared;
    final canArm = v.lastCardCall && v.myTurn && v.hand.length == 2;
    final current = Gh.cc(v.color);

    const order = {'coral': 0, 'azure': 1, 'lime': 2, 'amber': 3, 'wild': 4};
    const kinds = {'num': 0, 'skip': 1, 'reverse': 2, 'draw2': 3, 'wild': 4, 'wild4': 5};
    final hand = [...v.hand]..sort((a, b) {
        final c = (order[a.color] ?? 9).compareTo(order[b.color] ?? 9);
        if (c != 0) return c;
        final k = (kinds[a.kind] ?? 9).compareTo(kinds[b.kind] ?? 9);
        return k != 0 ? k : (a.value ?? 0).compareTo(b.value ?? 0);
      });

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
      child: Column(children: [
        // ------------------------------------------------ opponents
        LayoutBuilder(builder: (context, c) {
          final perRow = others.length >= 3 ? 2 : math.max(1, others.length);
          final w = (c.maxWidth - 8 * (perRow - 1)) / perRow;
          return Wrap(spacing: 8, runSpacing: 8, children: [
            for (final p in others)
              SizedBox(
                width: w,
                child: SeatChip(
                  room: room,
                  seat: p.seat,
                  active: !v.isFinished && p.seat == v.turnSeat,
                  color: Gh.lake,
                  line: '${p.cardCount} card${p.cardCount == 1 ? '' : 's'}${p.declared ? ' · Last card!' : ''}',
                  trailing: v.vulnerable == p.seat
                      ? FilledButton(
                          key: Key('catch-${p.seat}'),
                          style: FilledButton.styleFrom(backgroundColor: ext.danger, foregroundColor: scheme.onError, minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 12)),
                          onPressed: () => _act({'type': 'catch', 'target': p.seat}),
                          child: const Text('Catch!'),
                        )
                      : _MiniBack(count: p.cardCount),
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
          color: current,
          myTurn: v.myTurn,
        ),
        // ------------------------------------------------ table
        const SizedBox(height: 6),
        Expanded(
          child: FeltPanel(
            tone: FeltTone.cards,
            radius: 20,
            padding: const EdgeInsets.all(6),
            child: LayoutBuilder(builder: (context, c) {
            final cardW = math.min(96.0, math.min(c.maxWidth / 4.2, c.maxHeight * 0.62));
            return Center(
              child: Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.center, children: [
                // draw pile
                Column(mainAxisSize: MainAxisSize.min, children: [
                  Semantics(
                    button: canDraw,
                    label: 'Draw pile, ${v.deckCount} cards',
                    child: GestureDetector(
                      key: const Key('cc-draw-pile'),
                      onTap: canDraw ? () => _act({'type': 'draw'}) : null,
                      child: Stack(clipBehavior: Clip.none, children: [
                        Opacity(opacity: canDraw ? 1 : 0.75, child: ClashCardBack(width: cardW, highlighted: canDraw && v.playable.isEmpty)),
                        if (v.pendingDraw > 0)
                          Positioned(
                            right: -8,
                            top: -8,
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                              decoration: BoxDecoration(color: ext.danger, borderRadius: BorderRadius.circular(99)),
                              child: Text('+${v.pendingDraw}', style: TextStyle(color: scheme.onError, fontWeight: FontWeight.w900)),
                            ),
                          ),
                      ]),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text('${v.deckCount} left', style: t.bodySmall?.copyWith(color: _onFelt)),
                ]),
                SizedBox(width: cardW * 0.22),
                // discard pile, ringed with the colour in play
                Column(mainAxisSize: MainAxisSize.min, children: [
                  AnimatedContainer(
                    duration: settings.motion(const Duration(milliseconds: 220)),
                    padding: const EdgeInsets.all(5),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(cardW * 0.2),
                      border: Border.all(color: current, width: 3),
                      color: current.withValues(alpha: 0.14),
                    ),
                    child: AnimatedSwitcher(
                      duration: settings.motion(const Duration(milliseconds: 200)),
                      child: ClashCard(key: ValueKey(v.top.id), card: v.top, width: cardW),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text('Discard', style: t.bodySmall?.copyWith(color: _onFelt)),
                ]),
                SizedBox(width: cardW * 0.22),
                Column(mainAxisSize: MainAxisSize.min, children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(color: current, shape: BoxShape.circle, border: Border.all(color: const Color(0xFFFBF8F2), width: 3), boxShadow: Gh.shadow(context)),
                  ),
                  const SizedBox(height: 4),
                  Text(cap(v.color), style: t.labelLarge?.copyWith(color: Colors.white)),
                  const SizedBox(height: 12),
                  Icon(v.dir == 1 ? Icons.rotate_right_rounded : Icons.rotate_left_rounded, size: 30, color: _onFelt),
                  Text(v.dir == 1 ? 'Clockwise' : 'Reversed', style: t.bodySmall?.copyWith(color: _onFelt)),
                ]),
              ]),
            );
          }),
          ),
        ),
        const SizedBox(height: 8),
        // ------------------------------------------------ actions
        Row(children: [
          if (v.lastCardCall)
            Expanded(
              child: canLateCall
                  ? FilledButton(
                      key: const Key('cc-last-card'),
                      style: FilledButton.styleFrom(backgroundColor: ext.accentFill, foregroundColor: ext.onAccent),
                      onPressed: () => _act({'type': 'declare'}),
                      child: const Text('Last card!'),
                    )
                  : OutlinedButton.icon(
                      key: const Key('cc-last-card'),
                      style: _armed ? OutlinedButton.styleFrom(backgroundColor: ext.accent.withValues(alpha: 0.14), side: BorderSide(color: ext.accent, width: 2)) : null,
                      onPressed: canArm ? () => setState(() => _armed = !_armed) : null,
                      icon: Icon(_armed ? Icons.check_circle_rounded : Icons.campaign_outlined, size: 18),
                      label: Text(_armed ? 'Calling it' : 'Last card!'),
                    ),
            ),
          if (v.lastCardCall) const SizedBox(width: 8),
          Expanded(
            child: canPass
                ? FilledButton(key: const Key('cc-pass'), onPressed: () => _act({'type': 'pass'}), child: const Text('Pass'))
                : FilledButton(
                    key: const Key('cc-draw'),
                    onPressed: canDraw ? () => _act({'type': 'draw'}) : null,
                    child: Text(v.pendingDraw > 0 ? 'Draw ${v.pendingDraw}' : 'Draw'),
                  ),
          ),
        ]),
        const SizedBox(height: 8),
        // ------------------------------------------------ hand
        Row(children: [
          Text('Your hand', style: t.labelLarge),
          const SizedBox(width: 8),
          MutedText('${hand.length} card${hand.length == 1 ? '' : 's'}${(me?.declared ?? false) ? ' · Last card called' : ''}'),
        ]),
        const SizedBox(height: 4),
        LayoutBuilder(builder: (context, c) {
          const cardW = 70.0;
          const raise = 16.0;
          return SizedBox(
            height: cardW / ClashCard.aspect + raise + 4,
            child: hand.isEmpty
                ? const Center(child: MutedText('No cards'))
                : SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minWidth: c.maxWidth),
                      child: Row(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                        for (final card in hand)
                          Align(
                            // overlap long hands; the last card keeps its full width so nothing is clipped
                            widthFactor: hand.length > 4 && card != hand.last ? 0.7 : 1.0,
                            alignment: Alignment.bottomLeft,
                            child: Builder(builder: (context) {
                              final playable = v.playable.contains(card.id);
                              return Semantics(
                                button: true,
                                label: '${ccCardName(card)}${playable ? ', playable' : ''}',
                                child: GestureDetector(
                                  key: Key('cc-card-${card.id}'),
                                  onTap: () => _play(card),
                                  child: AnimatedPadding(
                                    duration: settings.motion(const Duration(milliseconds: 160)),
                                    padding: EdgeInsets.only(bottom: playable ? raise : 0, top: playable ? 0 : raise),
                                    child: ClashCard(
                                      card: card,
                                      width: cardW,
                                      highlighted: playable,
                                      dimmed: v.myTurn && !playable,
                                      tag: card.id == v.drawnCardId ? 'Drawn' : null,
                                    ),
                                  ),
                                ),
                              );
                            }),
                          ),
                      ]),
                    ),
                  ),
          );
        }),
      ]),
    );
  }
}

class _MiniBack extends StatelessWidget {
  final int count;
  const _MiniBack({required this.count});
  @override
  Widget build(BuildContext context) => Container(
        width: 26,
        height: 36,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: Gh.ccWild, borderRadius: BorderRadius.circular(6), border: Border.all(color: _cardEdge, width: 1.5)),
        child: Text('$count', style: const TextStyle(color: _cardEdge, fontWeight: FontWeight.w800, fontSize: 13)),
      );
}

/// Face-down card: charcoal with a blue ellipse and a "CC" mark.
class ClashCardBack extends StatelessWidget {
  final double width;
  final bool highlighted;
  const ClashCardBack({super.key, required this.width, this.highlighted = false});
  @override
  Widget build(BuildContext context) {
    final radius = width * 0.14;
    return Container(
      width: width,
      height: width / ClashCard.aspect,
      decoration: BoxDecoration(
        color: Gh.ccWild,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: highlighted ? Gh.ochre : _cardEdge, width: highlighted ? 3.5 : 3),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.5), blurRadius: 10, offset: const Offset(2.5, 4))],
      ),
      child: Stack(children: [
        Positioned.fill(child: CustomPaint(painter: _BackMarkPainter(width))),
        Positioned.fill(child: CardFinish(radius: radius)),
      ]),
    );
  }
}

class _BackMarkPainter extends CustomPainter {
  final double width;
  const _BackMarkPainter(this.width);
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    canvas.save();
    canvas.translate(w / 2, h / 2);
    canvas.rotate(-24 * math.pi / 180);
    canvas.drawOval(Rect.fromCenter(center: Offset.zero, width: w * 0.62, height: h * 0.6), Paint()..color = Gh.accent);
    canvas.restore();
    final tp = TextPainter(
      text: TextSpan(text: 'CC', style: TextStyle(fontSize: w * 0.3, fontWeight: FontWeight.w900, color: Gh.ivory, height: 1)),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, Offset((w - tp.width) / 2, (h - tp.height) / 2));
  }

  @override
  bool shouldRepaint(_BackMarkPainter old) => old.width != width;
}

/// An original Color Clash card face.
class ClashCard extends StatelessWidget {
  static const aspect = 0.68;
  final CcCard card;
  final double width;
  final bool highlighted;

  /// Darkened (but still opaque) — used for cards that cannot be played right now.
  final bool dimmed;
  final String? tag;
  const ClashCard({super.key, required this.card, required this.width, this.highlighted = false, this.dimmed = false, this.tag});

  String? get _text => switch (card.kind) { 'num' => '${card.value ?? 0}', 'draw2' => '+2', 'wild4' => '+4', _ => null };
  IconData? get _icon => switch (card.kind) { 'skip' => Icons.block_rounded, 'reverse' => Icons.sync_rounded, _ => null };

  Widget _symbol(double size, Color color) {
    if (_text != null) {
      // 6 and 9 are underlined so they can be told apart when the corner label is upside down
      final ambiguous = card.kind == 'num' && (card.value == 6 || card.value == 9);
      return Text(
        _text!,
        textScaler: TextScaler.noScaling,
        style: TextStyle(
          fontSize: size,
          height: 1,
          fontWeight: FontWeight.w900,
          color: color,
          decoration: ambiguous ? TextDecoration.underline : null,
          decorationColor: color,
        ),
      );
    }
    if (_icon != null) return Icon(_icon, size: size, color: color);
    return SizedBox(width: size, height: size, child: const CustomPaint(painter: _WildMotif()));
  }

  @override
  Widget build(BuildContext context) {
    final base = Gh.cc(card.color);
    final h = width / aspect;
    return Container(
      width: width,
      height: h,
      foregroundDecoration: dimmed ? BoxDecoration(color: Colors.black.withValues(alpha: 0.45), borderRadius: BorderRadius.circular(width * 0.14)) : null,
      decoration: BoxDecoration(
        color: base,
        borderRadius: BorderRadius.circular(width * 0.14),
        border: Border.all(color: _cardEdge, width: highlighted ? 3.5 : 2.5),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: highlighted ? 0.5 : 0.4), blurRadius: highlighted ? 11 : 8, offset: Offset(highlighted ? 3 : 2, highlighted ? 5 : 3.5))],
      ),
      child: Stack(children: [
        Center(
          child: card.isWild
              ? Stack(alignment: Alignment.center, children: [
                  SizedBox(width: width * 0.7, height: width * 0.7, child: const CustomPaint(painter: _WildMotif())),
                  if (card.kind == 'wild4')
                    Container(
                      padding: EdgeInsets.symmetric(horizontal: width * 0.07, vertical: width * 0.03),
                      decoration: BoxDecoration(color: Gh.ccWild, borderRadius: BorderRadius.circular(99)),
                      child: _symbol(width * 0.3, _cardEdge),
                    ),
                ])
              : Transform.rotate(
                  angle: -0.35,
                  child: Container(
                    width: width * 0.74,
                    height: h * 0.52,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: _cardEdge, borderRadius: BorderRadius.all(Radius.elliptical(width * 0.4, h * 0.28))),
                    child: Transform.rotate(angle: 0.35, child: _symbol(width * 0.42, base)),
                  ),
                ),
        ),
        if (!card.isWild || card.kind == 'wild4') ...[
          Positioned(left: width * 0.08, top: width * 0.06, child: _symbol(width * 0.19, _cardEdge)),
          Positioned(right: width * 0.08, bottom: width * 0.06, child: Transform.rotate(angle: math.pi, child: _symbol(width * 0.19, _cardEdge))),
        ],
        Positioned.fill(child: CardFinish(radius: width * 0.12)),
        if (tag != null)
          Positioned(
            left: 0,
            right: 0,
            bottom: h * 0.04,
            child: Center(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(color: _cardEdge, borderRadius: BorderRadius.circular(99)),
                child: Text(tag!, textScaler: TextScaler.noScaling, style: const TextStyle(color: Gh.charcoal, fontSize: 10, fontWeight: FontWeight.w800)),
              ),
            ),
          ),
      ]),
    );
  }
}

/// Four-colour pinwheel used on wild cards and card backs.
class _WildMotif extends CustomPainter {
  const _WildMotif();
  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    const colors = [Gh.ccCoral, Gh.ccAzure, Gh.ccLime, Gh.ccAmber];
    for (var i = 0; i < 4; i++) {
      canvas.drawArc(rect, -math.pi / 2 + i * math.pi / 2, math.pi / 2, true, Paint()..color = colors[i]);
    }
    canvas.drawCircle(rect.center, size.shortestSide / 2, Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.shortestSide * 0.07
      ..color = _cardEdge);
  }

  @override
  bool shouldRepaint(_WildMotif oldDelegate) => false;
}
