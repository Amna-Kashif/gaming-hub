import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/api_client.dart';
import '../core/config.dart';
import '../core/protocol.dart';
import '../core/socket_service.dart';
import '../core/theme.dart';
import '../state/auth_state.dart';
import '../state/session_state.dart';
import '../state/settings_state.dart';
import 'brand.dart';

export 'brand.dart';

Color hexColor(String hex, [Color fallback = Gh.forest]) {
  final h = hex.replaceFirst('#', '');
  final v = int.tryParse(h.length == 6 ? 'FF$h' : h, radix: 16);
  return v == null ? fallback : Color(v);
}

void showSnack(BuildContext context, String message, {SnackBarAction? action}) {
  final m = ScaffoldMessenger.maybeOf(context);
  m?.hideCurrentSnackBar();
  m?.showSnackBar(SnackBar(content: Text(message), action: action, duration: const Duration(seconds: 4)));
}

String errorText(Object e) => e is ApiException ? e.message : 'Something went wrong. Please try again.';

String timeAgo(DateTime? t) {
  if (t == null) return '';
  final d = DateTime.now().difference(t);
  if (d.inMinutes < 1) return 'just now';
  if (d.inMinutes < 60) return '${d.inMinutes}m ago';
  if (d.inHours < 24) return '${d.inHours}h ago';
  if (d.inDays < 30) return '${d.inDays}d ago';
  return '${t.year}-${t.month.toString().padLeft(2, '0')}-${t.day.toString().padLeft(2, '0')}';
}

/// "5h 12m" until an epoch-ms instant ("soon" once it has passed).
String timeUntil(int epochMs, {DateTime? now}) {
  final left = DateTime.fromMillisecondsSinceEpoch(epochMs).difference(now ?? DateTime.now());
  if (left.inSeconds <= 0) return 'soon';
  if (left.inHours >= 1) return '${left.inHours}h ${left.inMinutes % 60}m';
  if (left.inMinutes >= 1) return '${left.inMinutes}m';
  return 'under a minute';
}

String ordinal(int n) {
  if (n % 100 >= 11 && n % 100 <= 13) return '${n}th';
  return switch (n % 10) { 1 => '${n}st', 2 => '${n}nd', 3 => '${n}rd', _ => '${n}th' };
}

/// Asks before a destructive or irreversible action. Resolves to true only on confirm.
Future<bool> confirmAction(
  BuildContext context, {
  required String title,
  required String message,
  required String confirmLabel,
  String cancelLabel = 'Cancel',
  bool destructive = false,
}) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(message),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(cancelLabel)),
        FilledButton(
          style: destructive ? FilledButton.styleFrom(backgroundColor: GhColors.of(ctx).danger, foregroundColor: Theme.of(ctx).colorScheme.onError) : null,
          onPressed: () => Navigator.pop(ctx, true),
          child: Text(confirmLabel),
        ),
      ],
    ),
  );
  return ok == true;
}

/// Bordered surface card (radius 16). [elevated] adds the soft brand shadow.
class GhCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? color;
  final Color? borderColor;
  final bool elevated;
  const GhCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap, this.color, this.borderColor, this.elevated = false});

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(Gh.radiusCard);
    final card = Material(
      color: color ?? Theme.of(context).colorScheme.surface,
      shape: RoundedRectangleBorder(borderRadius: radius, side: BorderSide(color: borderColor ?? GhColors.of(context).border)),
      clipBehavior: Clip.antiAlias,
      child: onTap == null ? Padding(padding: padding, child: child) : InkWell(onTap: onTap, child: Padding(padding: padding, child: child)),
    );
    if (!elevated) return card;
    return DecoratedBox(decoration: BoxDecoration(borderRadius: radius, boxShadow: Gh.shadow(context)), child: card);
  }
}

/// Avatar preset drawn as a game-piece emblem in a tinted circle with a matching ring.
class AvatarCircle extends StatelessWidget {
  final String? avatar;
  final double size;
  final bool? online;
  final Color? ring;
  const AvatarCircle(this.avatar, {super.key, this.size = 40, this.online, this.ring});

  @override
  Widget build(BuildContext context) {
    final id = avatarId(avatar);
    final tint = avatarTint(context, id);
    final circle = Semantics(
      label: '${avatarLabels[id] ?? 'Player'} avatar',
      image: true,
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: tint.withValues(alpha: 0.18),
          shape: BoxShape.circle,
          border: Border.all(color: ring ?? tint, width: ring != null ? 2.5 : 1.5),
        ),
        child: AvatarEmblem(id: id, size: size * 0.54, color: tint),
      ),
    );
    if (online == null) return circle;
    return Stack(clipBehavior: Clip.none, children: [
      circle,
      Positioned(
        right: -1,
        bottom: -1,
        child: Container(
          width: size * 0.3,
          height: size * 0.3,
          decoration: BoxDecoration(
            color: online! ? GhColors.of(context).success : GhColors.of(context).border,
            shape: BoxShape.circle,
            border: Border.all(color: Theme.of(context).colorScheme.surface, width: 2),
          ),
        ),
      ),
    ]);
  }
}

/// Small square game thumbnail (the cover art at icon size).
class GameGlyph extends StatelessWidget {
  final String gameType;
  final double size;
  const GameGlyph(this.gameType, {super.key, this.size = 44});
  @override
  Widget build(BuildContext context) => GameCover(gameType, width: size, height: size, radius: size * 0.26);
}

class SectionTitle extends StatelessWidget {
  final String text;
  final Widget? trailing;
  const SectionTitle(this.text, {super.key, this.trailing});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 28, bottom: 12),
        child: Row(children: [
          Expanded(child: Text(text, style: Theme.of(context).textTheme.titleLarge)),
          ?trailing,
        ]),
      );
}

/// Small rounded label. Tinted with [color] (defaults to muted).
class Pill extends StatelessWidget {
  final String text;
  final Color? color;
  final IconData? icon;
  const Pill(this.text, {super.key, this.color, this.icon});
  @override
  Widget build(BuildContext context) {
    final c = color ?? GhColors.of(context).muted;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: c.withValues(alpha: 0.13), borderRadius: BorderRadius.circular(8)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: 13, color: c), const SizedBox(width: 4)],
        Flexible(child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.labelSmall?.copyWith(color: c, fontWeight: FontWeight.w700, letterSpacing: 0.1))),
      ]),
    );
  }
}

class MutedText extends StatelessWidget {
  final String text;
  final TextAlign? align;
  final int? maxLines;
  const MutedText(this.text, {super.key, this.align, this.maxLines});
  @override
  Widget build(BuildContext context) => Text(
        text,
        textAlign: align,
        maxLines: maxLines,
        overflow: maxLines == null ? null : TextOverflow.ellipsis,
        style: Theme.of(context).textTheme.bodySmall?.copyWith(color: GhColors.of(context).muted, height: 1.35),
      );
}

class LoadingView extends StatelessWidget {
  const LoadingView({super.key});
  @override
  Widget build(BuildContext context) => const Center(child: Padding(padding: EdgeInsets.all(32), child: CircularProgressIndicator(strokeWidth: 3)));
}

// ---------------------------------------------------------------------------- skeletons

/// Pulses its child gently while content loads. Static when reduce-motion is on.
class SkeletonPulse extends StatefulWidget {
  final Widget child;
  const SkeletonPulse({super.key, required this.child});
  @override
  State<SkeletonPulse> createState() => _SkeletonPulseState();
}

class _SkeletonPulseState extends State<SkeletonPulse> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final still = (context.watch<SettingsState?>()?.reduceMotion ?? false) || MediaQuery.of(context).disableAnimations;
    if (still) {
      _c.stop();
      _c.value = 1;
    } else if (!_c.isAnimating) {
      _c.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Loading',
        child: ExcludeSemantics(child: FadeTransition(opacity: Tween(begin: 0.5, end: 1.0).animate(_c), child: widget.child)),
      );
}

/// A placeholder block.
class SkeletonBox extends StatelessWidget {
  final double? width;
  final double height;
  final double radius;
  const SkeletonBox({super.key, this.width, this.height = 14, this.radius = 8});
  @override
  Widget build(BuildContext context) => Container(
        width: width,
        height: height,
        decoration: BoxDecoration(color: GhColors.of(context).raised, borderRadius: BorderRadius.circular(radius)),
      );
}

/// Placeholder for a list of player / match rows.
class SkeletonList extends StatelessWidget {
  final int rows;
  final bool header;
  final EdgeInsetsGeometry padding;
  const SkeletonList({super.key, this.rows = 4, this.header = false, this.padding = EdgeInsets.zero});

  @override
  Widget build(BuildContext context) => SkeletonPulse(
        child: Padding(
          padding: padding,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            if (header) ...[const SkeletonBox(width: 150, height: 26), const SizedBox(height: 18)],
            for (var i = 0; i < rows; i++)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: GhCard(
                  padding: const EdgeInsets.all(12),
                  child: Row(children: [
                    const SkeletonBox(width: 40, height: 40, radius: 20),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        SkeletonBox(width: 120.0 + (i % 3) * 30),
                        const SizedBox(height: 8),
                        const SkeletonBox(width: 80, height: 10),
                      ]),
                    ),
                  ]),
                ),
              ),
          ]),
        ),
      );
}

/// Placeholder for a page made of large cards (dashboard, games library, profile).
class SkeletonPage extends StatelessWidget {
  final int cards;
  const SkeletonPage({super.key, this.cards = 3});
  @override
  Widget build(BuildContext context) => SkeletonPulse(
        child: ListView(
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
          children: [
            const Align(alignment: Alignment.centerLeft, child: SkeletonBox(width: 180, height: 28)),
            const SizedBox(height: 10),
            const Align(alignment: Alignment.centerLeft, child: SkeletonBox(width: 240, height: 12)),
            const SizedBox(height: 22),
            for (var i = 0; i < cards; i++) Padding(padding: const EdgeInsets.only(bottom: 14), child: SkeletonBox(height: i == 0 ? 132 : 104, radius: Gh.radiusCard)),
          ],
        ),
      );
}

// ---------------------------------------------------------------------------- error / offline / empty

/// Full-area "cannot reach the server" state with a Retry action.
class OfflineView extends StatelessWidget {
  final String? message;
  final Future<void> Function()? onRetry;
  final Widget? secondary;
  const OfflineView({super.key, this.message, this.onRetry, this.secondary});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(32),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
              width: 88,
              height: 88,
              decoration: BoxDecoration(color: ext.raised, shape: BoxShape.circle, border: Border.all(color: ext.border)),
              child: Icon(Icons.cloud_off_outlined, size: 38, color: ext.muted),
            ),
            const SizedBox(height: 20),
            Text("Can't reach ${Brand.name}", style: t.headlineSmall, textAlign: TextAlign.center),
            const SizedBox(height: 8),
            Text(
              message ?? 'Check your connection and try again.',
              style: t.bodyMedium?.copyWith(color: ext.muted),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 6),
            const MutedText('Server: ${AppConfig.serverUrl}', align: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 22),
              BusyButton(key: const Key('offline-retry'), icon: Icons.refresh_rounded, label: const Text('Retry'), onPressed: onRetry),
            ],
            if (secondary != null) ...[const SizedBox(height: 4), secondary!],
          ]),
        ),
      ),
    );
  }
}

/// Inline error with an optional retry (for a section of a screen).
class ErrorView extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;
  const ErrorView(this.message, {super.key, this.onRetry});
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(Icons.error_outline_rounded, size: 36, color: GhColors.of(context).muted),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 16),
              OutlinedButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh_rounded, size: 18), label: const Text('Try again')),
            ],
          ]),
        ),
      );
}

class EmptyView extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  final Widget? action;
  const EmptyView({super.key, required this.icon, required this.title, this.subtitle, this.action});
  @override
  Widget build(BuildContext context) {
    final ext = GhColors.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 20, horizontal: 16),
      child: SizedBox(
        width: double.infinity,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 56,
            height: 56,
            decoration: BoxDecoration(color: ext.raised, shape: BoxShape.circle),
            child: Icon(icon, size: 26, color: ext.muted),
          ),
          const SizedBox(height: 12),
          Text(title, style: Theme.of(context).textTheme.titleSmall, textAlign: TextAlign.center),
          if (subtitle != null) ...[const SizedBox(height: 4), MutedText(subtitle!, align: TextAlign.center)],
          if (action != null) ...[const SizedBox(height: 12), action!],
        ]),
      ),
    );
  }
}

/// Loads data once, shows a skeleton / offline-or-error state with retry, supports pull-to-refresh.
class AsyncView<T> extends StatefulWidget {
  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;
  final Widget? skeleton;
  const AsyncView({super.key, required this.load, required this.builder, this.skeleton});

  @override
  State<AsyncView<T>> createState() => AsyncViewState<T>();
}

class AsyncViewState<T> extends State<AsyncView<T>> {
  T? _data;
  bool _has = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    reload();
  }

  Future<void> reload() async {
    if (mounted && _error != null) setState(() => _error = null);
    try {
      final d = await widget.load();
      if (!mounted) return;
      setState(() {
        _data = d;
        _has = true;
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      if (_has) {
        showSnack(context, errorText(e));
      } else {
        setState(() => _error = e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final e = _error;
    if (e != null) {
      if (e is ApiException && e.isNetwork) return OfflineView(message: e.message, onRetry: reload);
      return ErrorView(errorText(e), onRetry: reload);
    }
    if (!_has) return widget.skeleton ?? const SkeletonPage();
    return RefreshIndicator(onRefresh: reload, child: widget.builder(context, _data as T, reload));
  }
}

// ---------------------------------------------------------------------------- status banners

class _StatusStrip extends StatelessWidget {
  final Color color;
  final Widget leading;
  final String text;
  final Widget? trailing;
  const _StatusStrip({required this.color, required this.leading, required this.text, this.trailing});
  @override
  Widget build(BuildContext context) => Material(
        color: Color.alphaBlend(color.withValues(alpha: 0.14), Theme.of(context).scaffoldBackgroundColor),
        child: Container(
          constraints: const BoxConstraints(minHeight: 40),
          padding: EdgeInsets.only(left: 20, right: trailing == null ? 20 : 8),
          decoration: BoxDecoration(border: Border(bottom: BorderSide(color: color.withValues(alpha: 0.35)))),
          child: Row(children: [
            leading,
            const SizedBox(width: 10),
            Expanded(child: Text(text, style: Theme.of(context).textTheme.labelLarge, maxLines: 1, overflow: TextOverflow.ellipsis)),
            ?trailing,
          ]),
        ),
      );
}

/// Slim banner shown while the realtime connection is down.
class ConnectionBanner extends StatelessWidget {
  const ConnectionBanner({super.key});
  @override
  Widget build(BuildContext context) {
    final signedIn = context.select<AuthState, bool>((a) => a.signedIn);
    final status = context.select<SessionState, SocketStatus>((s) => s.connection);
    if (!signedIn || status == SocketStatus.connected || status == SocketStatus.idle) return const SizedBox.shrink();
    final c = GhColors.of(context).highlight;
    return _StatusStrip(
      color: c,
      leading: SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: c)),
      text: status == SocketStatus.connecting ? 'Connecting…' : 'Reconnecting…',
    );
  }
}

/// Shown on the home shell while the user waits in public matchmaking, so the search can
/// always be cancelled no matter which tab is open.
class QueueBanner extends StatelessWidget {
  const QueueBanner({super.key});
  @override
  Widget build(BuildContext context) {
    final session = context.watch<SessionState>();
    final q = session.queue;
    if (!q.queued) return const SizedBox.shrink();
    final c = Theme.of(context).colorScheme.primary;
    return _StatusStrip(
      color: c,
      leading: SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: c)),
      text: 'Finding a ${GameTypes.label(q.gameType)} match${q.waiting != null ? ' · ${q.waiting}/${q.players ?? '?'} players' : '…'}',
      trailing: TextButton(onPressed: session.queueLeave, child: const Text('Cancel')),
    );
  }
}

/// Level badge + XP progress.
class XpBar extends StatelessWidget {
  final int level;
  final int into;
  final int forNext;
  const XpBar({super.key, required this.level, required this.into, required this.forNext});
  @override
  Widget build(BuildContext context) {
    final frac = forNext <= 0 ? 0.0 : (into / forNext).clamp(0.0, 1.0);
    final t = Theme.of(context).textTheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Text('Level $level', style: t.titleMedium),
        const Spacer(),
        MutedText('$into / $forNext XP'),
      ]),
      const SizedBox(height: 8),
      ClipRRect(
        borderRadius: BorderRadius.circular(99),
        child: LinearProgressIndicator(value: frac, minHeight: 8, color: GhColors.of(context).accentFill, semanticsLabel: 'Progress to level ${level + 1}'),
      ),
    ]);
  }
}

/// Countdown to an absolute server deadline (epoch ms), corrected by the session clock offset.
class DeadlineBar extends StatefulWidget {
  final int? deadline;
  final int totalMs;
  final int Function() serverNow;
  final Color? color;
  final int? start;

  /// Change colour in the last five seconds.
  final bool warn;
  const DeadlineBar({super.key, required this.deadline, required this.totalMs, required this.serverNow, this.color, this.start, this.warn = true});

  @override
  State<DeadlineBar> createState() => _DeadlineBarState();
}

class _DeadlineBarState extends State<DeadlineBar> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(milliseconds: 200), (_) {
      if (mounted && widget.deadline != null) setState(() {});
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final deadline = widget.deadline;
    final left = deadline == null ? 0 : (deadline - widget.serverNow()).clamp(0, 1 << 31);
    final total = widget.start != null && deadline != null ? (deadline - widget.start!) : widget.totalMs;
    final frac = deadline == null || total <= 0 ? 0.0 : (left / total).clamp(0.0, 1.0);
    final urgent = widget.warn && deadline != null && left <= 5000;
    final danger = GhColors.of(context).danger;
    final color = urgent ? danger : (widget.color ?? Theme.of(context).colorScheme.primary);
    return Row(children: [
      Expanded(
        child: ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: LinearProgressIndicator(value: frac, minHeight: 6, color: color),
        ),
      ),
      const SizedBox(width: 10),
      SizedBox(
        width: 34,
        child: Text(
          deadline == null ? '–' : '${(left / 1000).ceil()}s',
          textAlign: TextAlign.right,
          style: Theme.of(context).textTheme.labelLarge?.copyWith(color: urgent ? danger : null, fontFeatures: const [FontFeature.tabularFigures()]),
        ),
      ),
    ]);
  }
}

/// Runs an async socket/API action and shows a spinner on the button while it is pending.
class BusyButton extends StatefulWidget {
  final Future<void> Function()? onPressed;
  final Widget label;
  final IconData? icon;
  final bool outlined;
  final bool tonal;
  final bool expand;
  const BusyButton({super.key, required this.onPressed, required this.label, this.icon, this.outlined = false, this.tonal = false, this.expand = false});

  @override
  State<BusyButton> createState() => _BusyButtonState();
}

class _BusyButtonState extends State<BusyButton> {
  bool _busy = false;

  Future<void> _run() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await widget.onPressed!();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final enabled = widget.onPressed != null && !_busy;
    final child = Row(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
      if (_busy)
        const Padding(padding: EdgeInsets.only(right: 10), child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)))
      else if (widget.icon != null)
        Padding(padding: const EdgeInsets.only(right: 8), child: Icon(widget.icon, size: 20)),
      Flexible(child: widget.label),
    ]);
    final onPressed = enabled ? _run : null;
    final Widget btn = widget.outlined
        ? OutlinedButton(onPressed: onPressed, child: child)
        : widget.tonal
            ? FilledButton.tonal(onPressed: onPressed, child: child)
            : FilledButton(onPressed: onPressed, child: child);
    return widget.expand ? SizedBox(width: double.infinity, child: btn) : btn;
  }
}
