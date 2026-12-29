import 'package:flutter/material.dart';

import '../core/protocol.dart';
import '../core/theme.dart';
import 'table_art.dart';

// ---------------------------------------------------------------------------- logo

/// The GameHub mark: a forest-green rounded square holding four pips, 2×2 like a die face.
/// Three are ivory; the top-right one is mustard.
class GhMark extends StatelessWidget {
  final double size;
  const GhMark({super.key, this.size = 40});

  @override
  Widget build(BuildContext context) => Semantics(
        label: '${Brand.name} logo',
        image: true,
        child: SizedBox(
          width: size,
          height: size,
          child: CustomPaint(painter: GhMarkPainter(outline: Theme.of(context).brightness == Brightness.dark ? GhColors.dark.border : null)),
        ),
      );
}

class GhMarkPainter extends CustomPainter {
  /// Hairline around the tile, used on dark backgrounds where forest green has little contrast.
  final Color? outline;
  const GhMarkPainter({this.outline});

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide;
    final tile = RRect.fromRectAndRadius(Offset.zero & Size(s, s), Radius.circular(s * 0.26));
    canvas.drawRRect(tile, Paint()..color = Gh.forest);
    if (outline != null) {
      canvas.drawRRect(
          tile.deflate(0.5),
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1
            ..color = outline!);
    }
    final pip = s * 0.22;
    const centres = [Offset(0.33, 0.33), Offset(0.67, 0.33), Offset(0.33, 0.67), Offset(0.67, 0.67)];
    for (var i = 0; i < 4; i++) {
      final c = Offset(centres[i].dx * s, centres[i].dy * s);
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromCenter(center: c, width: pip, height: pip), Radius.circular(pip * 0.36)),
        Paint()..color = i == 1 ? Gh.ochre : Gh.ivory,
      );
    }
  }

  @override
  bool shouldRepaint(GhMarkPainter oldDelegate) => oldDelegate.outline != outline;
}

/// Mark + "GAMEHUB" wordmark in the heading font.
class GhLogo extends StatelessWidget {
  final double size;
  final bool showWordmark;
  final Color? color;
  const GhLogo({super.key, this.size = 32, this.showWordmark = true, this.color});

  @override
  Widget build(BuildContext context) {
    if (!showWordmark) return GhMark(size: size);
    return Row(mainAxisSize: MainAxisSize.min, children: [
      GhMark(size: size),
      SizedBox(width: size * 0.32),
      ExcludeSemantics(
        child: Text(
          Brand.wordmark,
          textScaler: TextScaler.noScaling,
          style: ghHeading(context, size: size * 0.62, color: color).copyWith(letterSpacing: size * 0.05, height: 1),
        ),
      ),
    ]);
  }
}

// ---------------------------------------------------------------------------- avatars

const _avatarTints = [Gh.ludoAccent, Gh.forest, Gh.accentDeep, Gh.lake, Gh.moss, Gh.ochre];
const _avatarTintsDark = [Color(0xFFD08A5E), Gh.sage, Color(0xFFD9A77A), Color(0xFF7FAAC6), Color(0xFF93BC80), Color(0xFFE2B95F)];

/// Tint of an avatar preset (rotates through the six brand hues in catalogue order).
Color avatarTint(BuildContext context, String id) {
  final i = avatarIds.indexOf(id);
  final list = Theme.of(context).brightness == Brightness.dark ? _avatarTintsDark : _avatarTints;
  return list[(i < 0 ? id.hashCode.abs() : i) % list.length];
}

/// Material icon for an emblem, or null when it is drawn by [_EmblemPainter].
IconData? _emblemIcon(String id) => switch (id) {
      'owl' => Icons.casino_rounded, // Die
      'cat' => Icons.star_rounded, // Star
      'rocket' => Icons.navigation_rounded, // Arrow
      'ghost' => Icons.nightlight_round, // Moon
      'dragon' => Icons.local_fire_department_rounded, // Flame
      'octopus' => Icons.waves_rounded, // Wave
      'unicorn' => Icons.diamond_rounded, // Diamond
      'alien' => Icons.eco_rounded, // Leaf
      'tiger' => Icons.wb_sunny_rounded, // Sun
      _ => null, // Pawn, Crown, Rook and unknown ids are painted
    };

/// Solid game-piece glyph for an avatar preset.
class AvatarEmblem extends StatelessWidget {
  final String id;
  final double size;
  final Color color;
  const AvatarEmblem({super.key, required this.id, required this.size, required this.color});

  @override
  Widget build(BuildContext context) {
    final icon = _emblemIcon(id);
    if (icon != null) return Icon(icon, size: size, color: color);
    return SizedBox(width: size, height: size, child: CustomPaint(painter: _EmblemPainter(id, color)));
  }
}

class _EmblemPainter extends CustomPainter {
  final String id;
  final Color color;
  const _EmblemPainter(this.id, this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide;
    final p = Paint()..color = color;
    Offset o(double x, double y) => Offset(x * s, y * s);
    switch (id) {
      case 'panda': // Crown
        final path = Path()
          ..moveTo(0.14 * s, 0.74 * s)
          ..lineTo(0.14 * s, 0.32 * s)
          ..lineTo(0.34 * s, 0.50 * s)
          ..lineTo(0.50 * s, 0.22 * s)
          ..lineTo(0.66 * s, 0.50 * s)
          ..lineTo(0.86 * s, 0.32 * s)
          ..lineTo(0.86 * s, 0.74 * s)
          ..close();
        canvas.drawPath(path, p);
        canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(0.14 * s, 0.78 * s, 0.86 * s, 0.86 * s), Radius.circular(0.03 * s)), p);
      case 'robot': // Rook
        final top = Path()
          ..addRect(Rect.fromLTRB(0.22 * s, 0.14 * s, 0.34 * s, 0.30 * s))
          ..addRect(Rect.fromLTRB(0.44 * s, 0.14 * s, 0.56 * s, 0.30 * s))
          ..addRect(Rect.fromLTRB(0.66 * s, 0.14 * s, 0.78 * s, 0.30 * s))
          ..addRect(Rect.fromLTRB(0.22 * s, 0.26 * s, 0.78 * s, 0.38 * s));
        canvas.drawPath(top, p);
        canvas.drawPath(
            Path()
              ..moveTo(0.30 * s, 0.38 * s)
              ..lineTo(0.70 * s, 0.38 * s)
              ..lineTo(0.74 * s, 0.72 * s)
              ..lineTo(0.26 * s, 0.72 * s)
              ..close(),
            p);
        canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(0.18 * s, 0.74 * s, 0.82 * s, 0.86 * s), Radius.circular(0.04 * s)), p);
      default: // Pawn (also the fallback for ids this build does not know)
        canvas.drawCircle(o(0.5, 0.27), 0.15 * s, p);
        canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(0.33 * s, 0.40 * s, 0.67 * s, 0.47 * s), Radius.circular(0.03 * s)), p);
        canvas.drawPath(
            Path()
              ..moveTo(0.40 * s, 0.47 * s)
              ..lineTo(0.60 * s, 0.47 * s)
              ..quadraticBezierTo(0.62 * s, 0.66 * s, 0.76 * s, 0.76 * s)
              ..lineTo(0.24 * s, 0.76 * s)
              ..quadraticBezierTo(0.38 * s, 0.66 * s, 0.40 * s, 0.47 * s)
              ..close(),
            p);
        canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTRB(0.18 * s, 0.77 * s, 0.82 * s, 0.88 * s), Radius.circular(0.04 * s)), p);
    }
  }

  @override
  bool shouldRepaint(_EmblemPainter old) => old.id != id || old.color != color;
}

// ---------------------------------------------------------------------------- reactions

IconData reactionIcon(String emote) => switch (emote) {
      'clap' => Icons.celebration_rounded,
      'laugh' => Icons.sentiment_very_satisfied_rounded,
      'wow' => Icons.bolt_rounded,
      'think' => Icons.psychology_alt_rounded,
      'sad' => Icons.sentiment_dissatisfied_rounded,
      'heart' => Icons.favorite_rounded,
      _ => Icons.add_reaction_outlined,
    };

Color reactionColor(BuildContext context, String emote) {
  final ext = GhColors.of(context);
  return switch (emote) {
    'clap' => ext.highlight,
    'laugh' => ext.success,
    'wow' => ext.accent,
    'heart' => ext.danger,
    _ => Theme.of(context).brightness == Brightness.dark ? const Color(0xFF7FAAC6) : Gh.lake,
  };
}

// ---------------------------------------------------------------------------- game cover art

/// Rendered table-top cover for a game: felt plus the game's objects (see `table_art.dart`).
class GameCover extends StatelessWidget {
  final String gameType;
  final double? width;
  final double? height;
  final double radius;
  const GameCover(this.gameType, {super.key, this.width, this.height, this.radius = Gh.radiusCard});

  @override
  Widget build(BuildContext context) {
    final ext = GhColors.of(context);
    final CustomPainter painter = switch (gameType) {
      GameTypes.ludo || GameTypes.wordBattle || GameTypes.colorClash => TableCoverPainter(gameType),
      _ => _PlainCover(ext.raised),
    };
    return Semantics(
      label: '${GameTypes.label(gameType)} cover art',
      image: true,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(radius),
        child: RepaintBoundary(child: SizedBox(width: width, height: height, child: CustomPaint(painter: painter))),
      ),
    );
  }
}

class _PlainCover extends CustomPainter {
  final Color bg;
  const _PlainCover(this.bg);
  @override
  void paint(Canvas canvas, Size size) => canvas.drawRect(Offset.zero & size, Paint()..color = bg);
  @override
  bool shouldRepaint(_PlainCover old) => old.bg != bg;
}
