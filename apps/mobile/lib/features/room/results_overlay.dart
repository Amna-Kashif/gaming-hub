import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/models/game_views.dart';
import '../../core/models/room.dart';
import '../../core/theme.dart';
import '../../state/session_state.dart';
import '../../widgets/common.dart';
import '../../widgets/tiles.dart';
import '../game/game_common.dart';

/// Shown over the finished board: ranking, scores and the rewards from `game_finished`
/// (XP, ranked points, rating change, completed daily challenges, new achievements),
/// with Rematch, Back to lobby and Leave.
class ResultsOverlay extends StatefulWidget {
  final RoomView room;
  final GameView view;
  final GameFinished? result;
  final VoidCallback onLeave;
  const ResultsOverlay({super.key, required this.room, required this.view, required this.result, required this.onLeave});

  @override
  State<ResultsOverlay> createState() => _ResultsOverlayState();
}

class _ResultsOverlayState extends State<ResultsOverlay> {
  bool _hidden = false;
  Map<String, String> _achievementNames = const {};
  Map<String, String> _challengeNames = const {};

  @override
  void initState() {
    super.initState();
    _loadNames();
  }

  /// Rewards carry achievement and challenge ids; resolve them to display names from the server.
  Future<void> _loadNames() async {
    final api = context.read<ApiClient>();
    try {
      final all = await api.achievements();
      if (mounted) setState(() => _achievementNames = {for (final a in all) a.id: a.name});
    } catch (_) {
      // Fall back to showing ids.
    }
    try {
      final daily = await api.challenges();
      if (mounted) setState(() => _challengeNames = {for (final c in daily.challenges) c.id: c.title});
    } catch (_) {
      // Fall back to a generic label.
    }
  }

  Widget _reward(BuildContext context, IconData icon, Color color, String title, String label) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(color: color.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(9)),
            child: Icon(icon, size: 18, color: color),
          ),
          const SizedBox(width: 12),
          Expanded(child: Text(title, style: Theme.of(context).textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
          const SizedBox(width: 8),
          MutedText(label),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final scheme = Theme.of(context).colorScheme;
    final room = widget.room;
    final result = widget.result;
    final session = context.read<SessionState>();
    final mySeat = room.yourSeat;
    final winner = result?.winnerSeat ?? widget.view.winner;
    final ranking = result?.ranking ?? [?winner, for (final s in room.seats) if (s.seat != winner) s.seat];
    final reward = result?.rewards[mySeat];
    final iWon = winner != null && winner == mySeat;
    final voted = room.rematchVotes.contains(mySeat);
    final humans = room.seats.where((s) => !s.isAI).length;

    if (_hidden) {
      return Align(
        alignment: Alignment.bottomCenter,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: FilledButton.icon(onPressed: () => setState(() => _hidden = false), icon: const Icon(Icons.emoji_events_outlined), label: const Text('Show results')),
        ),
      );
    }

    return ColoredBox(
      color: Colors.black.withValues(alpha: 0.5),
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: GhCard(
              key: const Key('results-card'),
              elevated: true,
              padding: const EdgeInsets.all(20),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Container(
                  width: 64,
                  height: 64,
                  decoration: BoxDecoration(
                    color: (iWon ? ext.highlight : ext.muted).withValues(alpha: 0.14),
                    shape: BoxShape.circle,
                    border: Border.all(color: iWon ? ext.highlight : ext.border, width: 1.5),
                  ),
                  child: Icon(iWon ? Icons.emoji_events_rounded : Icons.flag_outlined, size: 32, color: iWon ? ext.highlight : ext.muted),
                ),
                const SizedBox(height: 12),
                Text(
                  iWon ? 'You won!' : (winner != null ? '${room.nameOf(winner)} wins' : 'Match over'),
                  style: t.headlineSmall,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                for (var i = 0; i < ranking.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(children: [
                      SizedBox(width: 34, child: Text(result == null && i > 0 ? '–' : ordinal(i + 1), style: t.titleSmall?.copyWith(color: i == 0 ? null : ext.muted))),
                      SeatAvatar(room: room, seat: ranking[i], size: 34, ring: ranking[i] == mySeat ? scheme.primary : null),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          ranking[i] == mySeat ? '${room.nameOf(ranking[i])} (you)' : room.nameOf(ranking[i]),
                          style: t.titleSmall,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (result?.scores[ranking[i]] != null) Text('${result!.scores[ranking[i]]}', style: t.titleMedium),
                    ]),
                  ),
                if (reward != null) ...[
                  const Divider(height: 24),
                  _reward(context, Icons.bolt_rounded, ext.accent, '+${reward.xp} XP', 'Experience'),
                  if (reward.points != 0) _reward(context, Icons.public_rounded, scheme.primary, '${reward.points > 0 ? '+' : ''}${reward.points} points', 'Ranked'),
                  if (reward.ratingDelta != 0)
                    _reward(
                      context,
                      reward.ratingDelta > 0 ? Icons.trending_up_rounded : Icons.trending_down_rounded,
                      reward.ratingDelta > 0 ? ext.success : ext.danger,
                      '${reward.ratingDelta > 0 ? '+' : ''}${reward.ratingDelta} rating',
                      'Skill rating',
                    ),
                  for (final id in reward.challengesCompleted) _reward(context, Icons.flag_rounded, ext.success, _challengeNames[id] ?? 'Daily challenge', 'Challenge complete'),
                  for (final id in reward.newAchievements) _reward(context, Icons.workspace_premium_rounded, ext.highlight, _achievementNames[id] ?? id, 'New achievement'),
                ] else if (result == null) ...[
                  const SizedBox(height: 4),
                  const MutedText('Final scores were sent while you were away. See your match history for details.', align: TextAlign.center),
                ],
                const SizedBox(height: 20),
                BusyButton(
                  key: const Key('results-rematch'),
                  expand: true,
                  icon: Icons.replay_rounded,
                  label: Text(voted ? 'Waiting for others (${room.rematchVotes.length}/$humans)' : 'Rematch'),
                  onPressed: voted ? null : () => runAck(context, session.rematch()),
                ),
                const SizedBox(height: 8),
                BusyButton(
                  key: const Key('results-lobby'),
                  expand: true,
                  outlined: true,
                  icon: Icons.meeting_room_outlined,
                  label: const Text('Back to lobby'),
                  onPressed: () => runAck(context, session.returnToLobby()),
                ),
                const SizedBox(height: 4),
                Row(children: [
                  Expanded(child: TextButton(onPressed: () => setState(() => _hidden = true), child: const Text('View board'))),
                  const SizedBox(width: 8),
                  Expanded(child: TextButton(key: const Key('results-leave'), onPressed: widget.onLeave, child: const Text('Leave'))),
                ]),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
