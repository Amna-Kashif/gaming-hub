import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/models/models.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/account_state.dart';
import '../../state/auth_state.dart';
import '../../state/catalog_state.dart';
import '../../state/session_state.dart';
import '../../widgets/common.dart';
import '../../widgets/tiles.dart';
import '../games/game_detail_screen.dart';

/// Home dashboard, entirely from `GET /dashboard` (plus the live `online` count of `GET /games`).
class DashboardTab extends StatelessWidget {
  final void Function(int tab) onOpenTab;
  const DashboardTab({super.key, required this.onOpenTab});

  @override
  Widget build(BuildContext context) {
    final api = context.read<ApiClient>();
    final account = context.read<AccountState>();
    final catalog = context.read<CatalogState>();
    return AsyncView<Dashboard>(
      load: () async {
        final d = await api.dashboard();
        account.noteDashboard(d);
        catalog.load(force: true); // refreshes the live activity numbers alongside the dashboard
        return d;
      },
      builder: (context, d, reload) => _DashboardBody(d: d, reload: reload, onOpenTab: onOpenTab),
    );
  }
}

class _DashboardBody extends StatelessWidget {
  final Dashboard d;
  final Future<void> Function() reload;
  final void Function(int tab) onOpenTab;
  const _DashboardBody({required this.d, required this.reload, required this.onOpenTab});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final catalog = context.watch<CatalogState>();
    // Username / avatar can change on the profile tab; prefer the live auth user for those.
    final live = context.watch<AuthState>().user;
    final u = d.user;
    final winRate = u.totalGames == 0 ? 0 : (u.totalWins * 100 / u.totalGames).round();

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
      children: [
        Row(children: [
          const GhLogo(size: 26),
          const Spacer(),
          if (catalog.online > 0) Pill('${catalog.online} online', color: ext.success, icon: Icons.circle),
        ]),
        const SizedBox(height: 22),
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const MutedText('Welcome back'),
              const SizedBox(height: 2),
              Text(live?.username ?? u.username, style: t.headlineMedium, maxLines: 1, overflow: TextOverflow.ellipsis),
            ]),
          ),
          const SizedBox(width: 12),
          InkWell(
            customBorder: const CircleBorder(),
            onTap: () => onOpenTab(4),
            child: AvatarCircle(live?.avatar ?? u.avatar, size: 52),
          ),
        ]),
        const SizedBox(height: 18),
        GhCard(
          elevated: true,
          child: Column(children: [
            XpBar(level: u.level, into: u.xpIntoLevel, forNext: u.xpForNext),
            const SizedBox(height: 16),
            Row(children: [
              StatBox('Games', '${u.totalGames}'),
              StatBox('Wins', '${u.totalWins}'),
              StatBox('Win rate', '$winRate%'),
              StatBox('Rating', '${d.rating}'),
            ]),
            if (d.winStreak >= 2) ...[
              const SizedBox(height: 12),
              Pill('${d.winStreak} wins in a row', color: ext.accent, icon: Icons.local_fire_department_rounded),
            ],
          ]),
        ),
        if (d.activeRoom != null) ...[
          const SizedBox(height: 12),
          _ActiveRoomBanner(room: d.activeRoom!, reload: reload),
        ],
        if (d.daily.challenges.isNotEmpty) ...[
          const SizedBox(height: 16),
          DailyChallengesCard(daily: d.daily),
        ],
        const SectionTitle('Recommended for you'),
        SizedBox(
          height: 186,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            clipBehavior: Clip.none,
            itemCount: d.recommended.length,
            separatorBuilder: (_, _) => const SizedBox(width: 12),
            itemBuilder: (context, i) {
              final id = d.recommended[i];
              final info = catalog.byId(id);
              return SizedBox(
                width: 168,
                child: GhCard(
                  padding: EdgeInsets.zero,
                  onTap: () {
                    if (info != null) {
                      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => GameDetailScreen(game: info)));
                    } else {
                      onOpenTab(1);
                    }
                  },
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    GameCover(id, width: 168, height: 104, radius: 0),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(info?.name ?? GameTypes.label(id), style: t.titleMedium, maxLines: 1, overflow: TextOverflow.ellipsis),
                        const SizedBox(height: 2),
                        MutedText(info?.activityLine ?? info?.tagline ?? 'Tap to play', maxLines: 2),
                      ]),
                    ),
                  ]),
                ),
              );
            },
          ),
        ),
        SectionTitle('Friends online', trailing: TextButton(onPressed: () => onOpenTab(2), child: const Text('All friends'))),
        if (d.onlineFriends.isEmpty)
          GhCard(
            child: EmptyView(
              icon: Icons.group_outlined,
              title: d.friendCount == 0 ? 'No friends yet' : 'Nobody is online right now',
              subtitle: d.friendCount == 0 ? 'Find players by username on the Friends tab.' : 'Friends appear here when they are online.',
              action: d.friendCount == 0 ? OutlinedButton(onPressed: () => onOpenTab(2), child: const Text('Find friends')) : null,
            ),
          )
        else
          SizedBox(
            height: 88,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: d.onlineFriends.length,
              separatorBuilder: (_, _) => const SizedBox(width: 14),
              itemBuilder: (context, i) {
                final f = d.onlineFriends[i];
                return SizedBox(
                  width: 68,
                  child: Column(children: [
                    AvatarCircle(f.avatar, size: 54, online: true),
                    const SizedBox(height: 6),
                    Text(f.username, style: t.labelSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                  ]),
                );
              },
            ),
          ),
        const SectionTitle('Recent matches'),
        if (d.recentMatches.isEmpty)
          const GhCard(child: EmptyView(icon: Icons.history_rounded, title: 'No matches yet', subtitle: 'Finish a game and it will show up here.'))
        else
          for (final m in d.recentMatches) Padding(padding: const EdgeInsets.only(bottom: 8), child: MatchTile(m)),
        if (d.recentAchievements.isNotEmpty) ...[
          const SectionTitle('Latest achievements'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final a in d.recentAchievements) Pill(a.name, color: ext.highlight, icon: Icons.workspace_premium_rounded),
          ]),
        ],
        SectionTitle('Top players', trailing: TextButton(onPressed: () => onOpenTab(3), child: const Text('Leaderboards'))),
        if (d.leaderboard.isEmpty)
          const GhCard(child: EmptyView(icon: Icons.leaderboard_outlined, title: 'No results yet', subtitle: 'Be the first on the board.'))
        else
          for (final e in d.leaderboard)
            Padding(padding: const EdgeInsets.only(bottom: 8), child: LeaderboardRow(e, ranked: false, highlight: e.id == u.id)),
      ],
    );
  }
}

/// Today's three challenges with progress, XP and the time left until they reset (UTC midnight).
class DailyChallengesCard extends StatelessWidget {
  final DailyChallenges daily;
  const DailyChallengesCard({super.key, required this.daily});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    return GhCard(
      key: const Key('daily-challenges'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text('Daily challenges', style: t.titleLarge)),
          Pill('${daily.completedCount} / ${daily.challenges.length}', color: daily.completedCount == daily.challenges.length ? ext.success : null),
        ]),
        if (daily.resetsAt > 0) ...[
          const SizedBox(height: 2),
          MutedText('New set in ${timeUntil(daily.resetsAt)}'),
        ],
        for (var i = 0; i < daily.challenges.length; i++) ...[
          Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: i == 0 ? const SizedBox(height: 0) : const Divider()),
          ChallengeRow(daily.challenges[i]),
        ],
      ]),
    );
  }
}

class _ActiveRoomBanner extends StatelessWidget {
  final ActiveRoom room;
  final Future<void> Function() reload;
  const _ActiveRoomBanner({required this.room, required this.reload});

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return GhCard(
      color: scheme.primaryContainer.withValues(alpha: 0.6),
      borderColor: scheme.primary,
      child: Row(children: [
        GameGlyph(room.gameType, size: 44),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(room.status == 'playing' ? 'Match in progress' : 'Your room is open', style: Theme.of(context).textTheme.titleSmall),
            MutedText('${GameTypes.label(room.gameType)} · ${room.code}'),
          ]),
        ),
        BusyButton(
          label: const Text('Rejoin'),
          onPressed: () async {
            // The server re-sends room_state; the app opens the room as soon as it arrives.
            final ack = await context.read<SessionState>().sync();
            if (!ack.ok) {
              if (context.mounted) showSnack(context, ack.code == 'NOT_IN_ROOM' ? 'That room has closed.' : ack.message);
              await reload();
            }
          },
        ),
      ]),
    );
  }
}
