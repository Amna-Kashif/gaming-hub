import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/models/models.dart';
import '../core/protocol.dart';
import '../core/socket_service.dart';
import '../core/theme.dart';
import '../state/session_state.dart';
import 'common.dart';

/// Awaits a socket ack; on failure shows the server's message. Returns whether it succeeded.
Future<bool> runAck(BuildContext context, Future<Ack> future) async {
  final session = context.read<SessionState>();
  final messenger = ScaffoldMessenger.maybeOf(context);
  final ack = await future;
  if (ack.ok) return true;
  messenger?.hideCurrentSnackBar();
  messenger?.showSnackBar(SnackBar(
    content: Text(ack.message),
    action: ack.code == 'IN_GAME' ? SnackBarAction(label: 'Rejoin', onPressed: session.sync) : null,
  ));
  return false;
}

class MatchTile extends StatelessWidget {
  final MatchSummary match;
  const MatchTile(this.match, {super.key});

  @override
  Widget build(BuildContext context) {
    final ext = GhColors.of(context);
    final others = match.players.where((p) => !p.you).map((p) => p.name).join(', ');
    return GhCard(
      padding: const EdgeInsets.all(12),
      child: Row(children: [
        GameGlyph(match.gameType, size: 44),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Flexible(child: Text(GameTypes.label(match.gameType), style: Theme.of(context).textTheme.titleSmall, overflow: TextOverflow.ellipsis)),
              const SizedBox(width: 8),
              if (match.ranked) Pill('Ranked', color: ext.highlight),
            ]),
            const SizedBox(height: 2),
            MutedText(others.isEmpty ? timeAgo(match.finishedAt) : 'vs $others · ${timeAgo(match.finishedAt)}', maxLines: 1),
          ]),
        ),
        const SizedBox(width: 8),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Pill(match.won ? 'Win' : ordinal(match.placement), color: match.won ? ext.success : ext.muted),
          const SizedBox(height: 4),
          MutedText('+${match.xp} XP'),
        ]),
      ]),
    );
  }
}

class LeaderboardRow extends StatelessWidget {
  final LeaderboardEntry entry;
  final bool ranked;
  final bool highlight;
  const LeaderboardRow(this.entry, {super.key, required this.ranked, this.highlight = false});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final scheme = Theme.of(context).colorScheme;
    final podium = entry.rank <= 3;
    final medal = switch (entry.rank) { 1 => Gh.ochre, 2 => const Color(0xFFA9ADA6), 3 => const Color(0xFFB08D57), _ => null };
    return GhCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      color: highlight ? scheme.primaryContainer.withValues(alpha: 0.55) : null,
      borderColor: highlight ? scheme.primary : null,
      child: Row(children: [
        Container(
          width: 30,
          height: 30,
          alignment: Alignment.center,
          decoration: podium ? BoxDecoration(color: medal!.withValues(alpha: 0.22), shape: BoxShape.circle, border: Border.all(color: medal, width: 1.5)) : null,
          child: Text('${entry.rank}', style: t.titleSmall?.copyWith(color: podium ? null : ext.muted)),
        ),
        const SizedBox(width: 10),
        AvatarCircle(entry.avatar, size: 38),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(highlight ? '${entry.username} (you)' : entry.username, style: t.titleSmall, overflow: TextOverflow.ellipsis),
            MutedText('Lv ${entry.level} · ${entry.games} games · ${entry.winRate}% wins', maxLines: 1),
          ]),
        ),
        const SizedBox(width: 8),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(ranked ? '${entry.points}' : '${entry.wins}', style: t.titleMedium),
          MutedText(ranked ? 'points' : 'wins'),
        ]),
      ]),
    );
  }
}

class PlayerTile extends StatelessWidget {
  final PlayerCard player;
  final Widget? trailing;
  final bool showPresence;
  final VoidCallback? onTap;
  const PlayerTile(this.player, {super.key, this.trailing, this.showPresence = true, this.onTap});

  @override
  Widget build(BuildContext context) => GhCard(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Row(children: [
            AvatarCircle(player.avatar, size: 42, online: showPresence ? player.online : null),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
                Text(player.username, style: Theme.of(context).textTheme.titleSmall, overflow: TextOverflow.ellipsis),
                MutedText(showPresence ? 'Level ${player.level} · ${player.online ? 'Online' : 'Offline'}' : 'Level ${player.level}'),
              ]),
            ),
            ?trailing,
          ]),
        ),
      );
}

class StatBox extends StatelessWidget {
  final String label;
  final String value;
  const StatBox(this.label, this.value, {super.key});
  @override
  Widget build(BuildContext context) => Expanded(
        child: Column(children: [
          Text(value, style: Theme.of(context).textTheme.titleLarge, maxLines: 1),
          const SizedBox(height: 2),
          MutedText(label, maxLines: 1),
        ]),
      );
}

/// One challenge row: title, description, progress bar, XP and a tick once completed.
class ChallengeRow extends StatelessWidget {
  final DailyChallenge challenge;
  const ChallengeRow(this.challenge, {super.key});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final c = challenge;
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(
        width: 36,
        height: 36,
        margin: const EdgeInsets.only(top: 2),
        decoration: BoxDecoration(
          color: c.completed ? ext.success : Colors.transparent,
          shape: BoxShape.circle,
          border: Border.all(color: c.completed ? ext.success : ext.border, width: 1.5),
        ),
        child: Icon(
          c.completed ? Icons.check_rounded : (c.game != null ? Gh.gameIcon(c.game) : Icons.flag_outlined),
          size: 18,
          color: c.completed ? Theme.of(context).colorScheme.surface : ext.muted,
        ),
      ),
      const SizedBox(width: 12),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(c.title, style: t.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
            const SizedBox(width: 8),
            Text('+${c.xp} XP', style: t.labelLarge?.copyWith(color: c.completed ? ext.success : ext.accent)),
          ]),
          MutedText(c.description),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(99),
                child: LinearProgressIndicator(
                  value: c.completed ? 1 : c.fraction,
                  minHeight: 6,
                  color: c.completed ? ext.success : ext.accentFill,
                  semanticsLabel: '${c.title} progress',
                ),
              ),
            ),
            const SizedBox(width: 10),
            MutedText(c.completed ? 'Done' : '${c.progress.clamp(0, c.goal)} / ${c.goal}'),
          ]),
        ]),
      ),
    ]);
  }
}
