import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../core/ludo_board.dart';
import '../core/theme.dart';

/// Rendered table-top artwork shared by the game screens and the cover art.
///
/// Nothing here is an image asset: felt, paper and maple grain are seeded dots and strokes,
/// objects carry a thickness edge, a bevel highlight and a soft contact shadow, and the light
/// always comes from the top-left. This mirrors `apps/web/src/components/brand.tsx`.

// ---------------------------------------------------------------------------- palette

/// Felt tones.
class FeltTone {
  static const ludo = Color(0xFF2F4A3B);
  static const word = Color(0xFF2B3C4A);
  static const cards = Color(0xFF33383A);
  static const table = Color(0xFF2E4538);
}

/// Ludo piece colours (red, green, yellow, blue), as printed on the board.
const kLudoPieces = [Color(0xFFB8443E), Color(0xFF3F7A56), Color(0xFFD9A441), Color(0xFF3F6C8C)];

const _ivory = Color(0xFFFBF7EC);
const _ink = Color(0xFF2A2620);

Color _lighten(Color c, double t) => Color.lerp(c, Colors.white, t)!;
Color _darken(Color c, double t) => Color.lerp(c, Colors.black, t)!;

// ---------------------------------------------------------------------------- helpers

Paint _blurred(Color color, double sigma) => Paint()
  ..color = color
  ..maskFilter = MaskFilter.blur(BlurStyle.normal, math.max(0.1, sigma));

/// Soft contact shadow, offset down-right from the light at the top-left.
void _contactShadow(Canvas canvas, RRect r, double dx, double dy, double sigma, [double alpha = 0.5]) {
  canvas.drawRRect(r.shift(Offset(dx, dy)), _blurred(Colors.black.withValues(alpha: alpha), sigma));
}

/// Fine deterministic speckle inside [bounds] (light and dark fibres / paper tooth).
void _speckle(Canvas canvas, Rect bounds, {required int seed, required int count, required Color color, double stroke = 1, bool fibres = false}) {
  if (count <= 0) return;
  final rnd = math.Random(seed);
  final n = fibres ? count * 2 : count;
  final pts = Float32List(n * 2);
  for (var i = 0; i < count; i++) {
    final x = bounds.left + rnd.nextDouble() * bounds.width;
    final y = bounds.top + rnd.nextDouble() * bounds.height;
    if (fibres) {
      final a = rnd.nextDouble() * math.pi;
      final l = 1.5 + rnd.nextDouble() * 2.5;
      pts[i * 4] = x;
      pts[i * 4 + 1] = y;
      pts[i * 4 + 2] = x + math.cos(a) * l;
      pts[i * 4 + 3] = y + math.sin(a) * l;
    } else {
      pts[i * 2] = x;
      pts[i * 2 + 1] = y;
    }
  }
  canvas.drawRawPoints(
    fibres ? ui.PointMode.lines : ui.PointMode.points,
    pts,
    Paint()
      ..color = color
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round,
  );
}

void _text(Canvas canvas, String s, Offset centre, double size, Color color, {FontWeight weight = FontWeight.w800, double rotate = 0}) {
  final tp = TextPainter(
    text: TextSpan(text: s, style: TextStyle(fontSize: size, fontWeight: weight, color: color, height: 1)),
    textDirection: TextDirection.ltr,
  )..layout();
  canvas.save();
  canvas.translate(centre.dx, centre.dy);
  if (rotate != 0) canvas.rotate(rotate);
  tp.paint(canvas, Offset(-tp.width / 2, -tp.height / 2));
  canvas.restore();
}

// ---------------------------------------------------------------------------- felt

/// Felt surface: base colour, fibre noise, a diagonal sheen and a corner vignette.
void paintFelt(Canvas canvas, Rect rect, Color base, {double radius = 0}) {
  canvas.save();
  final rr = RRect.fromRectAndRadius(rect, Radius.circular(radius));
  canvas.clipRRect(rr, doAntiAlias: true);
  canvas.drawRect(rect, Paint()..color = base);
  final count = math.min(5200, (rect.width * rect.height / 22).round());
  _speckle(canvas, rect, seed: 4, count: count, color: Colors.black.withValues(alpha: 0.2), stroke: 0.9, fibres: true);
  _speckle(canvas, rect, seed: 11, count: (count * 0.7).round(), color: Colors.white.withValues(alpha: 0.055), stroke: 0.9, fibres: true);
  canvas.drawRect(
    rect,
    Paint()
      ..shader = ui.Gradient.linear(rect.topLeft, rect.bottomRight, [Colors.white.withValues(alpha: 0.12), Colors.white.withValues(alpha: 0)], [0, 0.55]),
  );
  // elliptical vignette: transparent in the middle, black 50% in the corners
  canvas.save();
  canvas.translate(rect.left, rect.top);
  canvas.scale(rect.width, rect.height);
  canvas.drawRect(
    const Rect.fromLTWH(0, 0, 1, 1),
    Paint()
      ..shader = ui.Gradient.radial(const Offset(0.5, 0.46), 0.75, [Colors.black.withValues(alpha: 0), Colors.black.withValues(alpha: 0.5)], [0.55, 1]),
  );
  canvas.restore();
  canvas.restore();
}

final _feltCache = <String, ui.Picture>{};

ui.Picture _feltPicture(Color base, Size size, double radius) {
  final key = '${base.toARGB32()}-${size.width.round()}x${size.height.round()}-${radius.round()}';
  final hit = _feltCache[key];
  if (hit != null) return hit;
  final rec = ui.PictureRecorder();
  paintFelt(Canvas(rec), Offset.zero & size, base, radius: radius);
  final pic = rec.endRecording();
  if (_feltCache.length >= 24) _feltCache.remove(_feltCache.keys.first);
  return _feltCache[key] = pic;
}

/// Paints felt from a cached [ui.Picture], so repaints are one draw call.
class FeltPainter extends CustomPainter {
  final Color tone;
  final double radius;
  final bool edge;
  const FeltPainter(this.tone, {this.radius = 0, this.edge = true});

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    canvas.drawPicture(_feltPicture(tone, size, radius));
    if (edge) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(Offset.zero & size, Radius.circular(radius)).deflate(0.5),
        Paint()
          ..style = PaintingStyle.stroke
          ..color = Colors.white.withValues(alpha: 0.1),
      );
    }
  }

  @override
  bool shouldRepaint(FeltPainter old) => old.tone != tone || old.radius != radius || old.edge != edge;
}

/// A felt table top with a soft shadow under it; [child] sits on the felt.
class FeltPanel extends StatelessWidget {
  final Color tone;
  final double radius;
  final EdgeInsetsGeometry padding;
  final Widget? child;
  const FeltPanel({super.key, this.tone = FeltTone.ludo, this.radius = 20, this.padding = const EdgeInsets.all(10), this.child});

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(radius),
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.28), blurRadius: 12, offset: const Offset(0, 5))],
        ),
        child: RepaintBoundary(
          child: CustomPaint(painter: FeltPainter(tone, radius: radius), child: Padding(padding: padding, child: child)),
        ),
      );
}

// ---------------------------------------------------------------------------- die

const _diePips = <int, List<Offset>>{
  1: [Offset(.5, .5)],
  2: [Offset(.28, .28), Offset(.72, .72)],
  3: [Offset(.27, .27), Offset(.5, .5), Offset(.73, .73)],
  4: [Offset(.28, .28), Offset(.72, .28), Offset(.28, .72), Offset(.72, .72)],
  5: [Offset(.27, .27), Offset(.73, .27), Offset(.5, .5), Offset(.27, .73), Offset(.73, .73)],
  6: [Offset(.28, .25), Offset(.72, .25), Offset(.28, .5), Offset(.72, .5), Offset(.28, .75), Offset(.72, .75)],
};

/// A shaded ivory die whose top face is [rect] (a square). Value 0 draws a blank face.
void paintDie(Canvas canvas, Rect rect, int value) {
  final s = rect.width;
  canvas.save();
  canvas.translate(rect.left, rect.top);
  final r = Radius.circular(s * 0.19);
  final face = RRect.fromRectAndRadius(Rect.fromLTWH(0, 0, s, s), r);
  _contactShadow(canvas, face, s * 0.1, s * 0.16, s * 0.08, 0.45);
  canvas.drawRRect(face.shift(Offset(0, s * 0.055)), Paint()..color = const Color(0xFFBDB39C));
  canvas.drawRRect(
    face,
    Paint()..shader = ui.Gradient.linear(Offset.zero, Offset(s, s), const [Color(0xFFFFFEFA), Color(0xFFE4DCCA)]),
  );
  canvas.save();
  canvas.clipRRect(face);
  _speckle(canvas, Offset.zero & Size(s, s), seed: 8, count: (s * s / 28).round(), color: const Color(0xFF594D38).withValues(alpha: 0.1), stroke: 0.8);
  canvas.restore();
  canvas.drawRRect(
    face.deflate(1),
    Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = math.max(1, s * 0.025)
      ..color = Colors.white.withValues(alpha: 0.9),
  );
  canvas.drawRRect(
    face.deflate(0.5),
    Paint()
      ..style = PaintingStyle.stroke
      ..color = const Color(0xFF8E856F).withValues(alpha: 0.35),
  );
  final pr = s * 0.09;
  for (final p in _diePips[value] ?? const <Offset>[]) {
    final c = Offset(p.dx * s, p.dy * s);
    canvas.drawCircle(c.translate(0, s * 0.014), pr * 1.02, Paint()..color = Colors.white.withValues(alpha: 0.7));
    canvas.drawCircle(
      c,
      pr,
      Paint()
        ..shader = ui.Gradient.radial(c.translate(-pr * 0.3, -pr * 0.4), pr * 1.6, const [Color(0xFF5A5F58), Color(0xFF242824), Color(0xFF111412)], [0, 0.5, 1]),
    );
  }
  canvas.restore();
}

class _DiePainter extends CustomPainter {
  final int value;
  const _DiePainter(this.value);
  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide * 0.93;
    paintDie(canvas, Rect.fromLTWH(0, 0, s, s), value);
  }

  @override
  bool shouldRepaint(_DiePainter old) => old.value != value;
}

/// A die face widget. [size] is the full footprint including the thickness edge.
class DieView extends StatelessWidget {
  final int value;
  final double size;
  const DieView({super.key, required this.value, this.size = 56});
  @override
  Widget build(BuildContext context) => RepaintBoundary(child: SizedBox(width: size, height: size, child: CustomPaint(painter: _DiePainter(value))));
}

// ---------------------------------------------------------------------------- pawn

/// A glossy plastic pawn. [origin] is the centre of the head; [s] is the pawn's scale (width = 0.92 s).
void paintPawn(Canvas canvas, Offset origin, double s, Color color) {
  canvas.save();
  canvas.translate(origin.dx, origin.dy);
  // contact shadow
  canvas.drawOval(Rect.fromCenter(center: Offset(s * 0.22, s * 0.94), width: s * 1.1, height: s * 0.32), _blurred(Colors.black.withValues(alpha: 0.5), s * 0.06));
  final body = Path()
    ..moveTo(-s * 0.46, s * 0.92)
    ..quadraticBezierTo(-s * 0.42, s * 0.78, -s * 0.2, s * 0.62)
    ..quadraticBezierTo(-s * 0.1, s * 0.3, -s * 0.1, s * 0.12)
    ..lineTo(s * 0.1, s * 0.12)
    ..quadraticBezierTo(s * 0.1, s * 0.3, s * 0.2, s * 0.62)
    ..quadraticBezierTo(s * 0.42, s * 0.78, s * 0.46, s * 0.92)
    ..quadraticBezierTo(0, s * 1.08, -s * 0.46, s * 0.92)
    ..close();
  canvas.drawPath(
    body,
    Paint()..shader = ui.Gradient.linear(Offset(-s * 0.46, 0), Offset(s * 0.46, 0), [_lighten(color, 0.25), color, _darken(color, 0.35)], [0, 0.45, 1]),
  );
  canvas.drawOval(Rect.fromCenter(center: Offset(0, s * 0.9), width: s * 0.92, height: s * 0.24), Paint()..color = Colors.black.withValues(alpha: 0.18));
  final head = Offset(0, -s * 0.1);
  final hr = s * 0.27;
  canvas.drawCircle(
    head,
    hr,
    Paint()
      ..shader = ui.Gradient.radial(head.translate(-hr * 0.3, -hr * 0.4), hr * 1.5, [_lighten(color, 0.65), _lighten(color, 0.1), _darken(color, 0.4)], [0, 0.35, 1]),
  );
  canvas.save();
  canvas.translate(-s * 0.09, -s * 0.2);
  canvas.rotate(-0.52);
  canvas.drawOval(Rect.fromCenter(center: Offset.zero, width: s * 0.16, height: s * 0.1), Paint()..color = Colors.white.withValues(alpha: 0.75));
  canvas.restore();
  canvas.restore();
}

class _PawnPainter extends CustomPainter {
  final Color color;
  final Color? ring;
  final double ringT;
  const _PawnPainter(this.color, this.ring, this.ringT);

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 0.92;
    final origin = Offset(size.width / 2, s * 0.37);
    if (ring != null) {
      // legal-move marker: a flat ring on the board under the pawn (no glow)
      final base = Rect.fromCenter(center: Offset(size.width / 2, origin.dy + s * 0.93), width: s * (1.3 + 0.16 * ringT), height: s * (0.46 + 0.05 * ringT));
      canvas.drawOval(base, Paint()..color = color.withValues(alpha: 0.28));
      canvas.drawOval(
        base,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = math.max(1.6, s * 0.07)
          ..color = ring!.withValues(alpha: 0.95 - 0.4 * ringT),
      );
    }
    paintPawn(canvas, origin, s, color);
  }

  @override
  bool shouldRepaint(_PawnPainter old) => old.color != color || old.ring != ring || old.ringT != ringT;
}

/// A pawn widget; [size] is its width, its height is `size * 1.5`. Pass [ring] to mark it as movable.
class PawnPiece extends StatelessWidget {
  final Color color;
  final double size;
  final Color? ring;
  final double ringT;
  const PawnPiece({super.key, required this.color, required this.size, this.ring, this.ringT = 0});

  /// Fraction of the widget height at which the pawn touches the board.
  static const baseFraction = 0.9;
  static double heightFor(double size) => size * 1.5;

  @override
  Widget build(BuildContext context) => SizedBox(width: size, height: heightFor(size), child: CustomPaint(painter: _PawnPainter(color, ring, ringT)));
}

// ---------------------------------------------------------------------------- playing card

/// A paper card with a thickness-free soft shadow, grain and gloss. [topLeft] is the unrotated corner.
void paintPlayingCard(Canvas canvas, Offset topLeft, double w, Color color, String label, double rotate, {bool back = false}) {
  final h = w * 1.45;
  final pad = w * 0.075;
  canvas.save();
  canvas.translate(topLeft.dx, topLeft.dy);
  canvas.translate(w / 2, h);
  canvas.rotate(rotate);
  canvas.translate(-w / 2, -h);
  final card = RRect.fromRectAndRadius(Rect.fromLTWH(0, 0, w, h), Radius.circular(w * 0.14));
  _contactShadow(canvas, card, w * 0.07, w * 0.1, w * 0.08, 0.5);
  canvas.drawRRect(card, Paint()..color = const Color(0xFFFBF8F0));
  final inner = RRect.fromRectAndRadius(Rect.fromLTWH(pad, pad, w - pad * 2, h - pad * 2), Radius.circular(w * 0.09));
  canvas.drawRRect(inner, Paint()..color = back ? Gh.charcoal : color);
  canvas.save();
  canvas.translate(w / 2, h / 2);
  canvas.rotate(-24 * math.pi / 180);
  if (back) {
    canvas.restore();
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(pad * 2, pad * 2, w - pad * 4, h - pad * 4), Radius.circular(w * 0.07)),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = w * 0.02
        ..color = Gh.accent,
    );
    canvas.save();
    canvas.translate(w / 2, h / 2);
    canvas.rotate(-24 * math.pi / 180);
    canvas.drawOval(Rect.fromCenter(center: Offset.zero, width: w * 0.54, height: h * 0.54), Paint()..color = Gh.accent);
    canvas.restore();
    _text(canvas, 'CC', Offset(w / 2, h / 2), w * 0.34, Gh.ivory);
  } else {
    canvas.drawOval(Rect.fromCenter(center: Offset.zero, width: w * 0.62, height: h * 0.65), Paint()..color = const Color(0xFFFBF8F0));
    canvas.restore();
    _text(canvas, label, Offset(w / 2, h / 2), w * (label.length > 1 ? 0.4 : 0.5), color);
    _text(canvas, label, Offset(w * 0.17, h * 0.145), w * 0.19, const Color(0xFFFBF8F0));
    canvas.save();
    canvas.translate(w * 0.83, h * 0.855);
    canvas.rotate(math.pi);
    _text(canvas, label, Offset.zero, w * 0.19, const Color(0xFFFBF8F0));
    canvas.restore();
  }
  paintCardFinish(canvas, card);
  canvas.restore();
}

/// Paper grain, a glossy diagonal sheen and a hairline edge over a card-shaped [rrect].
void paintCardFinish(Canvas canvas, RRect rrect) {
  final b = rrect.outerRect;
  canvas.save();
  canvas.clipRRect(rrect);
  _speckle(canvas, b, seed: 8, count: (b.width * b.height / 22).round(), color: const Color(0xFF594D38).withValues(alpha: 0.13), stroke: 0.8);
  canvas.drawRect(
    b,
    Paint()
      ..shader = ui.Gradient.linear(b.topLeft, b.bottomRight, [Colors.white.withValues(alpha: 0.26), Colors.white.withValues(alpha: 0), Colors.black.withValues(alpha: 0.1)], [0, 0.55, 1]),
  );
  canvas.restore();
  canvas.drawRRect(
    rrect.deflate(0.5),
    Paint()
      ..style = PaintingStyle.stroke
      ..color = Colors.black.withValues(alpha: 0.18),
  );
}

/// Grain, gloss and edge on top of a [ClashCard]-style card, as a widget overlay.
class CardFinish extends StatelessWidget {
  final double radius;
  const CardFinish({super.key, required this.radius});
  @override
  Widget build(BuildContext context) => IgnorePointer(child: CustomPaint(painter: _CardFinishPainter(radius)));
}

class _CardFinishPainter extends CustomPainter {
  final double radius;
  const _CardFinishPainter(this.radius);
  @override
  void paint(Canvas canvas, Size size) => paintCardFinish(canvas, RRect.fromRectAndRadius(Offset.zero & size, Radius.circular(radius)));
  @override
  bool shouldRepaint(_CardFinishPainter old) => old.radius != radius;
}

/// The card back: charcoal with a blue ellipse and a "CC" mark.
class _CardBackPainter extends CustomPainter {
  const _CardBackPainter();
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final pad = w * 0.075;
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(pad * 1.3, pad * 1.3, w - pad * 2.6, h - pad * 2.6), Radius.circular(w * 0.08)),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = w * 0.02
        ..color = Gh.accent,
    );
    canvas.save();
    canvas.translate(w / 2, h / 2);
    canvas.rotate(-24 * math.pi / 180);
    canvas.drawOval(Rect.fromCenter(center: Offset.zero, width: w * 0.54, height: h * 0.54), Paint()..color = Gh.accent);
    canvas.restore();
    _text(canvas, 'CC', Offset(w / 2, h / 2), w * 0.3, Gh.ivory);
  }

  @override
  bool shouldRepaint(_CardBackPainter old) => false;
}

class CardBackMark extends StatelessWidget {
  final double width;
  const CardBackMark({super.key, required this.width});
  @override
  Widget build(BuildContext context) => SizedBox(width: width, height: width / 0.68, child: const CustomPaint(painter: _CardBackPainter()));
}

// ---------------------------------------------------------------------------- maple letter tile

const _tilePoints = {
  'A': 1, 'E': 1, 'I': 1, 'O': 1, 'U': 1, 'L': 1, 'N': 1, 'S': 1, 'T': 1, 'R': 1, 'D': 2, 'G': 2, 'B': 3, 'C': 3, 'M': 3, 'P': 3, 'F': 4, 'H': 4, 'V': 4, 'W': 4, 'Y': 4, 'K': 5, 'J': 8, 'X': 8, 'Q': 10, 'Z': 10,
};

/// Point value printed on a tile.
int tilePoints(String letter) => _tilePoints[letter.toUpperCase()] ?? 0;

/// A pale maple tile whose top face is [rect] (a square), with thickness below it.
void paintMapleTile(Canvas canvas, Rect rect, {bool shadow = true}) {
  final s = rect.width;
  canvas.save();
  canvas.translate(rect.left, rect.top);
  final r = Radius.circular(s * 0.14);
  final face = RRect.fromRectAndRadius(Rect.fromLTWH(0, 0, s, s), r);
  if (shadow) _contactShadow(canvas, face, s * 0.08, s * 0.16, s * 0.08, 0.5);
  canvas.drawRRect(face.shift(Offset(0, s * 0.1)), Paint()..color = const Color(0xFFBFA46A));
  canvas.drawRRect(face, Paint()..shader = ui.Gradient.linear(Offset.zero, Offset(s, s), const [Color(0xFFF3E4BE), Color(0xFFE0C98F)]));
  canvas.save();
  canvas.clipRRect(face);
  // grain: long thin horizontal strokes
  final rnd = math.Random(6);
  final lines = Float32List(60 * 4);
  for (var i = 0; i < 60; i++) {
    final y = rnd.nextDouble() * s;
    final x0 = rnd.nextDouble() * s * 0.5;
    lines[i * 4] = x0;
    lines[i * 4 + 1] = y;
    lines[i * 4 + 2] = x0 + s * (0.25 + rnd.nextDouble() * 0.6);
    lines[i * 4 + 3] = y + (rnd.nextDouble() - 0.5) * s * 0.02;
  }
  canvas.drawRawPoints(
    ui.PointMode.lines,
    lines,
    Paint()
      ..color = const Color(0xFF8C6B33).withValues(alpha: 0.16)
      ..strokeWidth = math.max(0.5, s * 0.012),
  );
  canvas.restore();
  canvas.drawRRect(
    face.deflate(1),
    Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = math.max(1, s * 0.03)
      ..color = Colors.white.withValues(alpha: 0.7),
  );
  canvas.restore();
}

class _MaplePainter extends CustomPainter {
  const _MaplePainter();
  @override
  void paint(Canvas canvas, Size size) => paintMapleTile(canvas, Rect.fromLTWH(0, 0, size.width, size.width));
  @override
  bool shouldRepaint(_MaplePainter old) => false;
}

/// A maple letter tile: engraved dark letter with a 1px light emboss and a small point number.
/// The footprint is `size` wide and `size * 1.1` tall (the extra tenth is the thickness edge).
class MapleTile extends StatelessWidget {
  final String letter;
  final double size;
  final bool showPoints;
  const MapleTile({super.key, required this.letter, this.size = 44, this.showPoints = true});

  @override
  Widget build(BuildContext context) {
    final pts = showPoints ? tilePoints(letter) : 0;
    return RepaintBoundary(
      child: SizedBox(
        width: size,
        height: size * 1.1,
        child: CustomPaint(
          painter: const _MaplePainter(),
          child: Stack(children: [
            Positioned(
              left: 0,
              top: 0,
              width: size,
              height: size,
              child: Center(
                child: Text(
                  letter.toUpperCase(),
                  textScaler: TextScaler.noScaling,
                  style: TextStyle(
                    fontSize: size * 0.58,
                    height: 1,
                    fontWeight: FontWeight.w800,
                    color: _ink,
                    shadows: [Shadow(color: Colors.white.withValues(alpha: 0.7), offset: const Offset(0, 1))],
                  ),
                ),
              ),
            ),
            if (pts > 0)
              Positioned(
                right: size * 0.12,
                bottom: size * 0.2,
                child: Text('$pts', textScaler: TextScaler.noScaling, style: TextStyle(fontSize: size * 0.2, height: 1, fontWeight: FontWeight.w700, color: _ink)),
              ),
          ]),
        ),
      ),
    );
  }
}

/// A recessed dark slot (inset shadow at the top-left, a faint lip at the bottom-right).
class RecessedSlotPainter extends CustomPainter {
  final double radius;
  const RecessedSlotPainter({this.radius = 7});

  @override
  void paint(Canvas canvas, Size size) {
    final r = RRect.fromRectAndRadius(Offset.zero & size, Radius.circular(radius));
    canvas.drawRRect(r.shift(const Offset(0, 1)), Paint()..color = Colors.white.withValues(alpha: 0.1));
    canvas.drawRRect(r, Paint()..color = const Color(0xFF1F2D38));
    canvas.save();
    canvas.clipRRect(r);
    final outside = Path.combine(PathOperation.difference, Path()..addRect(r.outerRect.inflate(20)), Path()..addRRect(r));
    canvas.drawPath(outside.shift(const Offset(1.5, 2.2)), _blurred(Colors.black.withValues(alpha: 0.55), 2.2));
    canvas.restore();
    canvas.drawRRect(
      r.deflate(0.5),
      Paint()
        ..style = PaintingStyle.stroke
        ..color = Colors.black.withValues(alpha: 0.5),
    );
  }

  @override
  bool shouldRepaint(RecessedSlotPainter old) => old.radius != radius;
}

// ---------------------------------------------------------------------------- ludo board

/// 15×15 Ludo board: red top-left, green top-right, yellow bottom-right, blue bottom-left.
///
/// The board is a fixed ivory print in a dark green frame, independent of the app theme (the
/// theme colours stay in the constructor for source compatibility). The frame is drawn outside
/// the [Size] it is given, so leave about 0.7 of a cell of room around it.
class LudoBoardPainter extends CustomPainter {
  final Color surface;
  final Color cellFill;
  final Color line;
  final Color star;
  final Set<int> activeColors;
  final bool frame;
  const LudoBoardPainter({required this.surface, required this.cellFill, required this.line, required this.star, required this.activeColors, this.frame = true});

  static const _yardOrigins = [Offset(0, 0), Offset(9, 0), Offset(9, 9), Offset(0, 9)];
  static const _lineColor = Color(0xFF6E6A5C);

  @override
  void paint(Canvas canvas, Size size) {
    final cell = size.shortestSide / 15;
    final side = cell * 15;
    final board = Rect.fromLTWH(0, 0, side, side);
    final boardR = RRect.fromRectAndRadius(board, Radius.circular(cell * 0.35));

    if (frame) {
      final m = cell * 0.7;
      final fr = RRect.fromRectAndRadius(board.inflate(m), Radius.circular(cell * 1.2));
      _contactShadow(canvas, fr, side * 0.025, side * 0.045, side * 0.03, 0.55);
      canvas.drawRRect(fr.shift(Offset(0, cell * 0.14)), Paint()..color = const Color(0xFF0F1814));
      canvas.drawRRect(
        fr,
        Paint()..shader = ui.Gradient.linear(fr.outerRect.topLeft, fr.outerRect.bottomRight, const [Color(0xFF3C5246), Color(0xFF24372E), Color(0xFF16221C)], [0, 0.5, 1]),
      );
      canvas.drawRRect(
        fr.deflate(1),
        Paint()
          ..style = PaintingStyle.stroke
          ..color = Colors.white.withValues(alpha: 0.22),
      );
    }

    canvas.save();
    canvas.clipRRect(boardR);
    canvas.drawRect(board, Paint()..shader = ui.Gradient.linear(board.topLeft, board.bottomRight, const [Color(0xFFFBF7EC), Color(0xFFEAE2D0)]));
    _speckle(canvas, board, seed: 8, count: 2600, color: const Color(0xFF594D38).withValues(alpha: 0.1), stroke: 0.9);

    final fill = Paint();
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = math.max(0.6, cell * 0.04)
      ..color = _lineColor.withValues(alpha: 0.55);
    Color tint(int c, [double alpha = 1]) => activeColors.contains(c) ? kLudoPieces[c].withValues(alpha: alpha) : Color.lerp(_ivory, kLudoPieces[c], 0.3)!;
    Rect cellRect(GridPoint p) => Rect.fromLTWH(p.x * cell, p.y * cell, cell, cell);

    // Yards: a coloured plate, an ivory inset and four dished sockets
    for (var c = 0; c < 4; c++) {
      final o = _yardOrigins[c];
      final col = tint(c);
      canvas.drawRect(Rect.fromLTWH(o.dx * cell, o.dy * cell, cell * 6, cell * 6), fill..color = col);
      final inset = RRect.fromRectAndRadius(Rect.fromLTWH((o.dx + 1) * cell, (o.dy + 1) * cell, cell * 4, cell * 4), Radius.circular(cell * 0.5));
      canvas.drawRRect(inset, fill..color = _ivory);
      canvas.drawRRect(inset, Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = cell * 0.05
        ..color = _darken(col, 0.25).withValues(alpha: 0.6));
      for (final slot in ludoYardCoords[c]) {
        _socket(canvas, Offset((slot.x + 0.5) * cell, (slot.y + 0.5) * cell), cell * 0.5, col);
      }
    }

    // Shared track
    for (var i = 0; i < ludoTrackCoords.length; i++) {
      final r = cellRect(ludoTrackCoords[i]);
      final start = ludoStartCells.indexOf(i);
      canvas.drawRect(r, fill..color = start >= 0 ? tint(start) : _ivory);
      canvas.drawRect(r, stroke);
      if (ludoSafeCells.contains(i)) {
        _star(canvas, r.center, cell * 0.3, start >= 0 ? _ivory.withValues(alpha: 0.9) : const Color(0xFF8C8670));
      }
    }

    // Home columns
    for (var c = 0; c < 4; c++) {
      for (var k = 0; k < 5; k++) {
        final r = cellRect(ludoHomeCoords[c][k]);
        canvas.drawRect(r, fill..color = tint(c, 0.9));
        canvas.drawRect(r, stroke);
      }
    }

    // Centre: four triangles meeting in the middle
    final mid = Offset(7.5 * cell, 7.5 * cell);
    final corners = [Offset(6 * cell, 6 * cell), Offset(9 * cell, 6 * cell), Offset(9 * cell, 9 * cell), Offset(6 * cell, 9 * cell)];
    // red = left edge, green = top edge, yellow = right edge, blue = bottom edge
    const edges = [(3, 0), (0, 1), (1, 2), (2, 3)];
    for (var c = 0; c < 4; c++) {
      final (a, b) = edges[c];
      final path = Path()
        ..moveTo(corners[a].dx, corners[a].dy)
        ..lineTo(corners[b].dx, corners[b].dy)
        ..lineTo(mid.dx, mid.dy)
        ..close();
      canvas.drawPath(path, fill..color = tint(c));
      canvas.drawPath(path, stroke);
    }
    canvas.drawRect(
      Rect.fromLTRB(6 * cell, 6 * cell, 9 * cell, 9 * cell),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = math.max(0.6, cell * 0.05)
        ..color = const Color(0xFF3F4A42).withValues(alpha: 0.5),
    );
    // printed-card sheen
    canvas.drawRect(board, Paint()..shader = ui.Gradient.linear(board.topLeft, board.bottomRight, [Colors.white.withValues(alpha: 0.14), Colors.white.withValues(alpha: 0)], [0, 0.55]));
    canvas.restore();
    // the board sits slightly proud of the frame: dark inner edge
    canvas.drawRRect(
      boardR,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2
        ..color = Colors.black.withValues(alpha: 0.4),
    );
  }

  /// A dished socket: darker rim at the top-left, light catching the bottom-right.
  void _socket(Canvas canvas, Offset c, double r, Color col) {
    canvas.drawCircle(c, r * 1.22, Paint()..color = _darken(col, 0.14));
    canvas.drawCircle(
      c,
      r,
      Paint()..shader = ui.Gradient.linear(c.translate(-r, -r), c.translate(r, r), [_darken(col, 0.38), _darken(col, 0.05), _lighten(col, 0.18)], [0, 0.55, 1]),
    );
    canvas.drawCircle(c.translate(r * 0.08, r * 0.1), r * 0.8, Paint()..color = col.withValues(alpha: 0.9));
    canvas.drawArc(
      Rect.fromCircle(center: c, radius: r * 1.1),
      0.2,
      1.3,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = math.max(0.6, r * 0.08)
        ..color = Colors.white.withValues(alpha: 0.35),
    );
  }

  void _star(Canvas canvas, Offset c, double r, Color color) {
    final path = Path();
    for (var i = 0; i < 10; i++) {
      final radius = i.isEven ? r : r * 0.45;
      final a = -math.pi / 2 + i * math.pi / 5;
      final p = Offset(c.dx + radius * math.cos(a), c.dy + radius * math.sin(a));
      if (i == 0) {
        path.moveTo(p.dx, p.dy);
      } else {
        path.lineTo(p.dx, p.dy);
      }
    }
    path.close();
    canvas.drawPath(path, Paint()..color = color);
  }

  @override
  bool shouldRepaint(LudoBoardPainter old) =>
      old.frame != frame || old.surface != surface || old.cellFill != cellFill || old.line != line || old.star != star || !_same(old.activeColors, activeColors);

  static bool _same(Set<int> a, Set<int> b) => a.length == b.length && a.containsAll(b);
}

// ---------------------------------------------------------------------------- covers

const _coverLudoPawns = <(double, double, double, int)>[(104, 76, 22, 0), (134, 118, 22, 3), (254, 46, 24, 1)];

/// Rendered table-top cover for a game: felt plus the game's objects, like the web `GameCover`.
class TableCoverPainter extends CustomPainter {
  final String game; // 'ludo' | 'word-battle' | 'color-clash'
  const TableCoverPainter(this.game);

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final tone = switch (game) { 'ludo' => FeltTone.ludo, 'word-battle' => FeltTone.word, _ => FeltTone.cards };
    final bounds = Offset.zero & size;
    canvas.drawPicture(_feltPicture(tone, size, 0));
    canvas.save();
    canvas.clipRect(bounds);
    // scene is authored in a 320×200 space
    final wide = size.width >= size.height * 1.3;
    final scale = wide ? math.max(size.width / 320, size.height / 200) : size.width / 260;
    canvas.translate(size.width / 2, size.height / 2);
    canvas.scale(scale);
    canvas.translate(-160, -100);
    switch (game) {
      case 'ludo':
        _ludo(canvas);
      case 'word-battle':
        _word(canvas);
      default:
        _clash(canvas);
    }
    canvas.restore();
  }

  void _ludo(Canvas canvas) {
    canvas.save();
    canvas.translate(44 + 75, 24 + 75);
    canvas.rotate(-8 * math.pi / 180);
    canvas.translate(-75, -75);
    LudoBoardPainter(surface: _ivory, cellFill: _ivory, line: Colors.black, star: Colors.black, activeColors: const {0, 1, 2, 3}).paint(canvas, const Size(150, 150));
    canvas.restore();
    for (final (x, y, s, c) in _coverLudoPawns.take(2)) {
      paintPawn(canvas, Offset(x, y), s, kLudoPieces[c]);
    }
    canvas.save();
    canvas.translate(222 + 27, 88 + 27);
    canvas.rotate(14 * math.pi / 180);
    paintDie(canvas, const Rect.fromLTWH(-27, -27, 54, 54), 5);
    canvas.restore();
    final (x, y, s, c) = _coverLudoPawns[2];
    paintPawn(canvas, Offset(x, y), s, kLudoPieces[c]);
  }

  void _word(Canvas canvas) {
    const top = [('W', 4), ('O', 1), ('R', 1), ('D', 2)];
    const topRot = [-5.0, 3.0, -2.0, 6.0];
    for (var i = 0; i < 4; i++) {
      _tile(canvas, 42 + i * 58.0, 50 + (i.isOdd ? 9 : 0), 50, top[i].$1, top[i].$2, topRot[i]);
    }
    const bottom = [('G', 2), ('O', 1), ('!', 0)];
    const botRot = [4.0, -4.0, 5.0];
    for (var i = 0; i < 3; i++) {
      _tile(canvas, 92 + i * 48.0, 126 + (i.isOdd ? -4.0 : 3.0), 40, bottom[i].$1, bottom[i].$2, botRot[i]);
    }
  }

  void _tile(Canvas canvas, double x, double y, double size, String letter, int points, double rotate) {
    canvas.save();
    canvas.translate(x + size / 2, y + size / 2);
    canvas.rotate(rotate * math.pi / 180);
    canvas.translate(-size / 2, -size / 2);
    paintMapleTile(canvas, Rect.fromLTWH(0, 0, size, size));
    _text(canvas, letter, Offset(size / 2, size * 0.5 + 1), size * 0.58, Colors.white.withValues(alpha: 0.65), weight: FontWeight.w800);
    _text(canvas, letter, Offset(size / 2, size * 0.5), size * 0.58, _ink);
    if (points > 0) _text(canvas, '$points', Offset(size * 0.8, size * 0.8), size * 0.2, _ink, weight: FontWeight.w700);
    canvas.restore();
  }

  void _clash(Canvas canvas) {
    paintPlayingCard(canvas, const Offset(26, 58), 56, Gh.charcoal, '', -6 * math.pi / 180, back: true);
    paintPlayingCard(canvas, const Offset(90, 42), 68, Gh.ccAzure, '7', -22 * math.pi / 180);
    paintPlayingCard(canvas, const Offset(128, 34), 68, Gh.ccAmber, '+2', -7 * math.pi / 180);
    paintPlayingCard(canvas, const Offset(168, 34), 68, Gh.ccCoral, '4', 9 * math.pi / 180);
    paintPlayingCard(canvas, const Offset(206, 44), 68, Gh.ccLime, '0', 24 * math.pi / 180);
  }

  @override
  bool shouldRepaint(TableCoverPainter old) => old.game != game;
}
